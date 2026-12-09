using DealZone.Application.Common.Interfaces;
using DealZone.Application.Common.Privacy;
using DealZone.Application.Companies.DTOs;
using DealZone.Domain.Catalog;
using DealZone.Domain.Companies;
using DealZone.Domain.Deals;
using DealZone.Domain.Identity;
using DealZone.Domain.Purchasing;
using DealZone.Domain.Rfqs;
using DealZone.Infrastructure.Options;
using DealZone.Infrastructure.Persistence;
using DealZone.Infrastructure.Services;
using Microsoft.Extensions.Logging.Abstractions;
using Microsoft.Extensions.Options;

namespace DealZone.IntegrationTests.Privacy;

/// <summary>
/// P0-3: before both parties confirm the deal, the supplier must not receive the buyer's
/// delivery address (RFQ, direct purchase, negotiation). After confirmation it is returned.
/// </summary>
public class BuyerContactVisibilityTests
{
    private const string Address = "12 Factory St, Block 7, 10th of Ramadan";

    private readonly DealZoneDbContext _db = TestServiceKit.NewContext();
    private readonly FakeCurrentUser _user = new();
    private readonly Guid _buyerUserId = Guid.NewGuid();
    private readonly Guid _supplierUserId = Guid.NewGuid();
    private readonly Company _buyer;
    private readonly Company _supplier;
    private readonly CatalogProduct _product;

    public BuyerContactVisibilityTests()
    {
        _db.Users.AddRange(
            new User { Id = _buyerUserId, Email = "buyer@test.local", FullName = "Buyer" },
            new User { Id = _supplierUserId, Email = "supplier@test.local", FullName = "Supplier" });
        _buyer = NewCompany("Buyer Co", CompanyType.Buyer, _buyerUserId);
        _supplier = NewCompany("Supplier Co", CompanyType.Supplier, _supplierUserId);
        var category = new MaterialCategory { Id = Guid.NewGuid(), Code = "TEX", NameAr = "نسيج", NameEn = "Textiles" };
        var unit = new UnitOfMeasure { Id = Guid.NewGuid(), Code = "m", NameAr = "متر", NameEn = "Metre" };
        _product = new CatalogProduct
        {
            Id = Guid.NewGuid(), CategoryId = category.Id, Category = category, UnitId = unit.Id, Unit = unit,
            SupplierCompanyId = _supplier.Id, NameAr = "قماش", NameEn = "Fabric", UnitPrice = 10,
        };
        _db.AddRange(category, unit, _product);
        _db.SaveChanges();
    }

    private Company NewCompany(string name, CompanyType type, Guid userId)
    {
        var c = new Company
        {
            Id = Guid.NewGuid(), LegalName = name, TradeName = name, CompanyType = type,
            Governorate = "Cairo", City = "Nasr City", VerificationStatus = CompanyVerificationStatus.Approved,
            PrimaryContactUserId = userId,
        };
        _db.Companies.Add(c);
        _db.CompanyMembers.Add(new CompanyMember { Id = Guid.NewGuid(), CompanyId = c.Id, UserId = userId, Role = CompanyRole.Owner, IsActive = true });
        return c;
    }

    private void ActAs(Guid userId, Company company)
    {
        _user.Id = userId;
        _user.CompanyId = company.Id;
    }

    /// <summary>Test marker: an order in Confirmed status whose purchase order is NOT yet confirmed by both parties.</summary>
    private const OrderStatus PoPending = OrderStatus.AwaitingQuotes;

    private Deal NewDeal(OrderStatus status, Action<Deal>? link = null)
    {
        var poConfirmed = status != PoPending;
        var deal = new Deal
        {
            Id = Guid.NewGuid(), DealNumber = "D-" + Guid.NewGuid().ToString("N")[..8], BuyerCompanyId = _buyer.Id,
            SupplierCompanyId = _supplier.Id, AgreedPrice = 100, Status = poConfirmed ? status : OrderStatus.Confirmed,
            ConfirmedByBuyerAtUtc = poConfirmed ? DateTimeOffset.UtcNow : null,
            ConfirmedBySupplierAtUtc = poConfirmed ? DateTimeOffset.UtcNow : null,
        };
        link?.Invoke(deal);
        _db.Deals.Add(deal);
        return deal;
    }

    // ---------- RFQ ----------

    private Rfq NewPublishedRfq()
    {
        var rfq = new Rfq
        {
            Id = Guid.NewGuid(), RfqNumber = "RFQ-T-1", BuyerCompanyId = _buyer.Id, Title = "Cotton",
            Status = RfqStatus.Published, DeliveryGovernorate = "Giza", DeliveryCity = "6th of October",
            DeliveryAddress = Address, ClosingDateUtc = DateTimeOffset.UtcNow.AddDays(5),
        };
        _db.Rfqs.Add(rfq);
        return rfq;
    }

    private RfqService RfqService() => new(_db, _user, TestServiceKit.NoOp<INotificationService>(), new FixedClock(),
        TestServiceKit.NoOp<IRfqNumberGenerator>(), TestServiceKit.NoOp<IRfqSupplierRouter>(), NullLogger<RfqService>.Instance);

    [Fact]
    public async Task Rfq_SupplierBeforeConfirmation_SeesGovernorateButNoAddress()
    {
        var rfq = NewPublishedRfq();
        _db.SaveChanges();
        ActAs(_supplierUserId, _supplier);

        var dto = await RfqService().GetRfqByIdAsync(rfq.Id);

        Assert.Equal(string.Empty, dto.DeliveryAddress);
        Assert.Equal("Giza", dto.DeliveryGovernorate);
        Assert.Equal("Buyer Co", dto.BuyerCompanyName);
    }

    [Fact]
    public async Task Rfq_SupplierWithUnconfirmedDeal_StillNoAddress()
    {
        var rfq = NewPublishedRfq();
        NewDeal(PoPending, d => d.RfqId = rfq.Id);
        _db.SaveChanges();
        ActAs(_supplierUserId, _supplier);

        var dto = await RfqService().GetRfqByIdAsync(rfq.Id);

        Assert.Equal(string.Empty, dto.DeliveryAddress);
    }

    [Fact]
    public async Task Rfq_SupplierAfterConfirmation_SeesAddress()
    {
        var rfq = NewPublishedRfq();
        NewDeal(OrderStatus.Confirmed, d => d.RfqId = rfq.Id);
        _db.SaveChanges();
        ActAs(_supplierUserId, _supplier);

        var dto = await RfqService().GetRfqByIdAsync(rfq.Id);

        Assert.Equal(Address, dto.DeliveryAddress);
    }

    [Fact]
    public async Task Rfq_BuyerAlwaysSeesOwnAddress()
    {
        var rfq = NewPublishedRfq();
        _db.SaveChanges();
        ActAs(_buyerUserId, _buyer);

        var dto = await RfqService().GetRfqByIdAsync(rfq.Id);

        Assert.Equal(Address, dto.DeliveryAddress);
    }

    // ---------- Direct purchase ----------

    private DirectPurchase NewPurchase(OrderStatus? dealStatus)
    {
        var p = new DirectPurchase
        {
            Id = Guid.NewGuid(), PurchaseNumber = "DP-T-1", BuyerCompanyId = _buyer.Id, BuyerUserId = _buyerUserId,
            SupplierCompanyId = _supplier.Id, CatalogProductId = _product.Id, Quantity = 5, UnitPrice = 10,
            DeliveryAddress = Address,
        };
        _db.DirectPurchases.Add(p);
        if (dealStatus.HasValue)
        {
            NewDeal(dealStatus.Value, d => { d.DirectPurchaseId = p.Id; d.Source = DealSource.DirectPurchase; });
        }
        return p;
    }

    private PurchasingService PurchasingService() => new(_db, _user, new FixedClock(),
        TestServiceKit.NoOp<INotificationService>(), Options.Create(new PricingSettings()), NullLogger<PurchasingService>.Instance);

    [Theory]
    [InlineData(null)]
    [InlineData(PoPending)]
    [InlineData(OrderStatus.Cancelled)]
    public async Task DirectPurchase_SupplierBeforeConfirmation_NoAddress(OrderStatus? status)
    {
        var p = NewPurchase(status);
        _db.SaveChanges();
        ActAs(_supplierUserId, _supplier);

        var byId = await PurchasingService().GetDirectPurchaseByIdAsync(p.Id);
        var list = await PurchasingService().GetDirectPurchasesAsync(new());

        Assert.Null(byId.DeliveryAddress);
        Assert.NotEmpty(list.Items);
        Assert.All(list.Items, i => Assert.Null(i.DeliveryAddress));
    }

    [Fact]
    public async Task DirectPurchase_SupplierAfterConfirmation_SeesAddress()
    {
        var p = NewPurchase(OrderStatus.Confirmed);
        _db.SaveChanges();
        ActAs(_supplierUserId, _supplier);

        var dto = await PurchasingService().GetDirectPurchaseByIdAsync(p.Id);

        Assert.Equal(Address, dto.DeliveryAddress);
    }

    [Fact]
    public async Task DirectPurchase_BuyerSeesOwnAddress()
    {
        var p = NewPurchase(null);
        _db.SaveChanges();
        ActAs(_buyerUserId, _buyer);

        var dto = await PurchasingService().GetDirectPurchaseByIdAsync(p.Id);

        Assert.Equal(Address, dto.DeliveryAddress);
    }

    // ---------- Negotiation ----------

    private ProductNegotiation NewNegotiation(OrderStatus? dealStatus)
    {
        var n = new ProductNegotiation
        {
            Id = Guid.NewGuid(), NegotiationNumber = "NEG-T-1", CatalogProductId = _product.Id,
            BuyerCompanyId = _buyer.Id, BuyerUserId = _buyerUserId, SupplierCompanyId = _supplier.Id,
            CurrentUnitPrice = 10, Quantity = 5, CurrentTotalPrice = 50, DeliveryAddress = Address,
            LastActionByCompanyId = _buyer.Id, LastActionByUserId = _buyerUserId,
        };
        _db.ProductNegotiations.Add(n);
        if (dealStatus.HasValue)
        {
            var deal = NewDeal(dealStatus.Value, d => { d.ProductNegotiationId = n.Id; d.Source = DealSource.ProductNegotiation; });
            n.DealId = deal.Id;
        }
        return n;
    }

    private NegotiationService NegotiationService() => new(_db, _user, new FixedClock(),
        TestServiceKit.NoOp<INotificationService>(), NullLogger<NegotiationService>.Instance);

    [Theory]
    [InlineData(null)]
    [InlineData(PoPending)]
    public async Task Negotiation_SupplierBeforeConfirmation_NoAddress(OrderStatus? status)
    {
        var n = NewNegotiation(status);
        _db.SaveChanges();
        ActAs(_supplierUserId, _supplier);

        var byId = await NegotiationService().GetNegotiationByIdAsync(n.Id);
        var list = await NegotiationService().GetMyNegotiationsAsync(new());

        Assert.Null(byId.DeliveryAddress);
        Assert.NotEmpty(list.Items);
        Assert.All(list.Items, i => Assert.Null(i.DeliveryAddress));
    }

    [Fact]
    public async Task Negotiation_SupplierAfterConfirmation_SeesAddress()
    {
        var n = NewNegotiation(OrderStatus.Confirmed);
        _db.SaveChanges();
        ActAs(_supplierUserId, _supplier);

        var dto = await NegotiationService().GetNegotiationByIdAsync(n.Id);

        Assert.Equal(Address, dto.DeliveryAddress);
    }

    [Fact]
    public async Task Negotiation_BuyerSeesOwnAddress()
    {
        var n = NewNegotiation(null);
        _db.SaveChanges();
        ActAs(_buyerUserId, _buyer);

        var dto = await NegotiationService().GetNegotiationByIdAsync(n.Id);

        Assert.Equal(Address, dto.DeliveryAddress);
    }

    // ---------- Rule itself ----------

    [Theory]
    [InlineData(OrderStatus.Confirmed, null, false, false)]   // PO not confirmed by both yet
    [InlineData(OrderStatus.Cancelled, null, true, false)]
    [InlineData(OrderStatus.Legacy, null, true, false)]
    [InlineData(OrderStatus.Confirmed, null, true, true)]
    [InlineData(OrderStatus.DepositPaid, null, true, true)]
    [InlineData(OrderStatus.Delivered, null, true, true)]
    [InlineData(OrderStatus.Completed, null, true, true)]
    [InlineData(OrderStatus.Rated, null, true, true)]
    [InlineData(OrderStatus.Disputed, OrderStatus.Confirmed, true, true)]
    [InlineData(OrderStatus.Disputed, OrderStatus.Confirmed, false, false)]
    public void IsDealConfirmed_FollowsStatusAndPurchaseOrder(OrderStatus status, OrderStatus? previous, bool poConfirmed, bool expected)
    {
        var deal = new Deal
        {
            Status = status, PreviousStatus = previous,
            ConfirmedByBuyerAtUtc = poConfirmed ? DateTimeOffset.UtcNow : null,
            ConfirmedBySupplierAtUtc = poConfirmed ? DateTimeOffset.UtcNow : null,
        };
        Assert.Equal(expected, ContactVisibility.IsDealConfirmed(deal));
        Assert.False(ContactVisibility.IsDealConfirmed(null));
    }

    // ---------- Public company profile ----------

    [Theory]
    [InlineData(typeof(PublicCompanyProfileResponse))]
    [InlineData(typeof(PublicSupplierSummaryResponse))]
    public void PublicProfileDtos_KeepWebsite_ButHaveNoPhoneEmailOrAddress(Type dto)
    {
        var names = dto.GetProperties().Select(p => p.Name.ToLowerInvariant()).ToList();
        Assert.DoesNotContain(names, n => n.Contains("phone") || n.Contains("email") || n.Contains("whatsapp") || n.Contains("address"));
        Assert.Contains("website", names);
    }
}
