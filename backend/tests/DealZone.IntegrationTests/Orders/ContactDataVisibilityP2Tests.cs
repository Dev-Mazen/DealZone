using DealZone.Application.Common.Interfaces;
using DealZone.Application.Shipping.DTOs;
using DealZone.Domain.Companies;
using DealZone.Domain.Deals;
using DealZone.Domain.Identity;
using DealZone.Domain.Shipping;
using DealZone.Infrastructure.Services;
using System.Text.Json;

namespace DealZone.IntegrationTests.Orders;

/// <summary>
/// P2 L-03: the company website is contact data (public profile / directory) and P2 L-04: shipment addresses are
/// contact data. Both go through ContactVisibility: hidden from the other party until the PO is confirmed.
/// </summary>
public class ContactDataVisibilityP2Tests : OrderFlowTestBase
{
    private const string Site = "https://supplier.example";

    public ContactDataVisibilityP2Tests()
    {
        Db.Companies.Single(c => c.Id == Supplier.Id).Website = Site;
        Db.SaveChanges();
        Db.ChangeTracker.Clear();
    }

    private sealed class Viewer(Guid? companyId, bool admin = false) : ICurrentCompanyContext
    {
        public Guid? UserId => Guid.NewGuid();
        public bool IsAuthenticated => companyId.HasValue || admin;
        public bool IsSystemAdmin => admin;
        public bool IsUserActive => true;
        public Guid? CompanyId => companyId;
        public string? LegalName => null;
        public string? TradeName => null;
        public CompanyType? CompanyType => null;
        public CompanyRole? MemberRole => null;
        public CompanyVerificationStatus? VerificationStatus => null;
        public bool IsCompanyActive => true;
        public bool IsCompanyDeleted => false;
        public bool CanPerformCommercialActivities => true;
    }

    private CompanyService Companies(Viewer v) => new(Db, User, Clock, v);

    [Fact]
    public async Task Website_IsHidden_FromVisitorsAndOtherCompanies_BeforeAConfirmedPO()
    {
        Assert.Null((await Companies(new Viewer(null)).GetPublicCompanyProfileAsync(Supplier.Id)).Website);
        Assert.Null((await Companies(new Viewer(Buyer.Id)).GetPublicCompanyProfileAsync(Supplier.Id)).Website);

        NewDeal(OrderStatus.Confirmed, poConfirmed: false); // PO not confirmed by both yet
        Assert.Null((await Companies(new Viewer(Buyer.Id)).GetPublicCompanyProfileAsync(Supplier.Id)).Website);

        var page = await Companies(new Viewer(Buyer.Id)).GetPublicSuppliersAsync(new Application.Companies.DTOs.CompanyDirectoryFilter());
        Assert.All(page.Items, s => Assert.Null(s.Website));
    }

    [Fact]
    public async Task Website_IsShown_AfterBothConfirmThePO_ToTheOtherPartyOnly()
    {
        NewDeal(OrderStatus.Confirmed, poConfirmed: true);
        Assert.Equal(Site, (await Companies(new Viewer(Buyer.Id)).GetPublicCompanyProfileAsync(Supplier.Id)).Website);
        Assert.Null((await Companies(new Viewer(Outsider.Id)).GetPublicCompanyProfileAsync(Supplier.Id)).Website);
    }

    [Fact]
    public async Task Website_IsHiddenAgain_WhenTheConfirmedOrderIsCancelled()
    {
        NewDeal(OrderStatus.Cancelled, poConfirmed: true);
        Assert.Null((await Companies(new Viewer(Buyer.Id)).GetPublicCompanyProfileAsync(Supplier.Id)).Website);
    }

    [Fact]
    public async Task Website_IsAlwaysShown_ToTheCompanyItself_AndAdmins()
    {
        Assert.Equal(Site, (await Companies(new Viewer(Supplier.Id)).GetPublicCompanyProfileAsync(Supplier.Id)).Website);
        Assert.Equal(Site, (await Companies(new Viewer(null, admin: true)).GetPublicCompanyProfileAsync(Supplier.Id)).Website);
    }

    private static Shipment NewShipment(Deal deal) => new()
    {
        Id = Guid.NewGuid(), DealId = deal.Id, ShipmentNumber = "SHP-1",
        PickupAddress = "12 Supplier St, Shubra", DeliveryAddress = "5 Buyer Rd, 10th of Ramadan",
        TrackingEventsJson = JsonSerializer.Serialize(new List<ShipmentTrackingEventDto>
        {
            new("Preparing", "12 Supplier St, Shubra", "Created", DateTimeOffset.UtcNow, "Admin"),
        }),
    };

    [Theory]
    [InlineData(false, false, false)]
    [InlineData(true, false, true)]
    [InlineData(false, true, true)]
    public void ShipmentAddresses_FollowTheContactRule(bool poConfirmed, bool admin, bool expectShown)
    {
        var deal = new Deal { Id = Guid.NewGuid(), BuyerCompanyId = Buyer.Id, SupplierCompanyId = Supplier.Id, Status = OrderStatus.Confirmed,
            ConfirmedByBuyerAtUtc = poConfirmed ? DateTimeOffset.UtcNow : null, ConfirmedBySupplierAtUtc = poConfirmed ? DateTimeOffset.UtcNow : null };

        var r = ShippingService.MapToShipmentResponse(NewShipment(deal), deal, null, admin);

        Assert.Equal(expectShown, r.PickupAddress is not null);
        Assert.Equal(expectShown, r.DeliveryAddress is not null);
        Assert.Equal(expectShown, r.TrackingEvents.Single().Location is not null);
    }
}
