using DealZone.Domain.Companies;
using DealZone.Domain.Deals;

namespace DealZone.IntegrationTests.Orders;

/// <summary>Item 11: each party's mobile / WhatsApp / detailed address only after both confirm the PO; admin always.</summary>
public class DealContactVisibilityTests : OrderFlowTestBase
{
    public DealContactVisibilityTests()
    {
        Db.CompanyContactDetails.Add(new CompanyContactDetails { CompanyId = Buyer.Id, CorporatePhone = "+201011111111", AddressLine1 = "12 Makram Ebeid", AddressLine2 = "Floor 3" });
        // Local format on purpose: must come back normalized (+20…) and as a wa.me number.
        Db.CompanyContactDetails.Add(new CompanyContactDetails { CompanyId = Supplier.Id, CorporatePhone = "0102 222 2222", AddressLine1 = "Industrial zone, hall 4" });
        Db.SaveChanges();
        Db.ChangeTracker.Clear();
    }

    [Fact]
    public async Task BeforeBothConfirm_OtherPartyHidden_OwnVisible()
    {
        var deal = NewDeal(OrderStatus.Confirmed, poConfirmed: false);

        ActAsSupplier();
        var c = (await DealService().GetDealByIdAsync(deal.Id)).Contacts!;
        Assert.False(c.Unlocked);
        Assert.Null(c.Buyer.Mobile);
        Assert.Null(c.Buyer.WhatsAppNumber);
        Assert.Null(c.Buyer.Address);
        Assert.Equal("Cairo", c.Buyer.Governorate);            // area stays visible
        Assert.Equal("+201022222222", c.Supplier.Mobile);       // own data
        Assert.Null(c.Buyer.LegalName);                         // legal name hidden before confirmation
        Assert.NotNull(c.Supplier.LegalName);

        ActAsBuyer();
        var b = (await DealService().GetDealByIdAsync(deal.Id)).Contacts!;
        Assert.Null(b.Supplier.Mobile);
        Assert.Null(b.Supplier.Address);
    }

    [Fact]
    public async Task AfterBothConfirm_BothDirectionsVisible_WithWhatsAppNumber()
    {
        var deal = NewDeal(OrderStatus.Confirmed, poConfirmed: true);

        ActAsBuyer();
        var b = (await DealService().GetDealByIdAsync(deal.Id)).Contacts!;
        Assert.True(b.Unlocked);
        Assert.Equal("+201022222222", b.Supplier.Mobile);
        Assert.Equal("201022222222", b.Supplier.WhatsAppNumber);
        Assert.Equal("Industrial zone, hall 4", b.Supplier.Address);
        Assert.Equal(Supplier.LegalName, b.Supplier.LegalName);

        ActAsSupplier();
        var s = (await DealService().GetDealByIdAsync(deal.Id)).Contacts!;
        Assert.Equal("201011111111", s.Buyer.WhatsAppNumber);
        Assert.Equal("12 Makram Ebeid, Floor 3", s.Buyer.Address);
    }

    [Fact]
    public async Task Admin_SeesEverything_BeforeConfirmation()
    {
        var deal = NewDeal(OrderStatus.Confirmed, poConfirmed: false);
        ActAsAdmin();
        var c = (await DealService().GetDealByIdAsync(deal.Id)).Contacts!;
        Assert.Equal("+201011111111", c.Buyer.Mobile);
        Assert.Equal("+201022222222", c.Supplier.Mobile);
    }

    [Theory]
    [InlineData(OrderStatus.Cancelled)]
    [InlineData(OrderStatus.Legacy)]
    public async Task CancelledOrLegacy_HidesAgain(OrderStatus status)
    {
        var deal = NewDeal(status, poConfirmed: true);
        ActAsBuyer();
        var c = (await DealService().GetDealByIdAsync(deal.Id)).Contacts!;
        Assert.False(c.Unlocked);
        Assert.Null(c.Supplier.Mobile);
    }

    [Fact]
    public async Task LandlineCorporatePhone_FallsBackToOwnerMobile_ForWhatsApp()
    {
        var details = Db.CompanyContactDetails.Single(d => d.CompanyId == Supplier.Id);
        details.CorporatePhone = "+2023888999"; // landline
        Db.SaveChanges();
        Db.ChangeTracker.Clear();
        var deal = NewDeal(OrderStatus.Confirmed, poConfirmed: true);

        ActAsBuyer();
        var c = (await DealService().GetDealByIdAsync(deal.Id)).Contacts!;
        Assert.Equal("+201022222222", c.Supplier.Mobile);         // the supplier owner's mobile
        Assert.Equal("201022222222", c.Supplier.WhatsAppNumber);
    }

    [Fact]
    public async Task PoNumber_IsIncluded_ForTheWhatsAppMessage()
    {
        var deal = NewDeal(OrderStatus.Confirmed, poConfirmed: true);
        Db.PurchaseOrders.Add(new PurchaseOrder { DealId = deal.Id, Number = "DZ-0042", Sequence = 42, SnapshotJson = "{}", Status = PurchaseOrderStatus.Active });
        Db.SaveChanges();
        Db.ChangeTracker.Clear();

        ActAsBuyer();
        Assert.Equal("DZ-0042", (await DealService().GetDealByIdAsync(deal.Id)).Contacts!.PurchaseOrderNumber);
    }
}
