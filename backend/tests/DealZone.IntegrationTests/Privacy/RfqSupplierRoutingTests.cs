using DealZone.Application.Common.Interfaces;
using DealZone.Domain.Catalog;
using DealZone.Domain.Companies;
using DealZone.Domain.Identity;
using DealZone.Domain.Rfqs;
using DealZone.Infrastructure.Options;
using DealZone.Infrastructure.Persistence;
using DealZone.Infrastructure.Services;
using Microsoft.Extensions.Logging.Abstractions;
using Microsoft.Extensions.Options;

namespace DealZone.IntegrationTests.Privacy;

/// <summary>
/// P0-5: an open RFQ is routed only to verified suppliers in the same category, then the same
/// sector; never to unverified suppliers, buyers, or suppliers of another sector. Cap from config.
/// </summary>
public class RfqSupplierRoutingTests
{
    private readonly DealZoneDbContext _db = TestServiceKit.NewContext();
    private readonly MaterialCategory _textiles = Cat("TEXTILES");
    private readonly MaterialCategory _cotton;
    private readonly MaterialCategory _denim;
    private readonly MaterialCategory _metals = Cat("METALS");
    private readonly MaterialCategory _rebar;
    private readonly UnitOfMeasure _unit = new() { Id = Guid.NewGuid(), Code = "m", NameAr = "متر", NameEn = "Metre" };
    private readonly Company _buyer;

    private static MaterialCategory Cat(string code, MaterialCategory? parent = null) =>
        new() { Id = Guid.NewGuid(), Code = code, NameAr = code, NameEn = code, ParentCategoryId = parent?.Id };

    public RfqSupplierRoutingTests()
    {
        _cotton = Cat("COTTON", _textiles);
        _denim = Cat("DENIM", _textiles);
        _rebar = Cat("REBAR", _metals);
        _db.AddRange(_textiles, _cotton, _denim, _metals, _rebar, _unit);
        _buyer = Company("Buyer", CompanyType.Buyer);
        _db.SaveChanges();
    }

    private Company Company(string name, CompanyType type, CompanyVerificationStatus status = CompanyVerificationStatus.Approved, string sector = "")
    {
        var userId = Guid.NewGuid();
        _db.Users.Add(new User { Id = userId, Email = $"{Guid.NewGuid():N}@test.local", FullName = name });
        var c = new Company
        {
            Id = Guid.NewGuid(), LegalName = name, TradeName = name, CompanyType = type, VerificationStatus = status,
            Governorate = "Cairo", City = "Cairo", IndustrySector = sector, PrimaryContactUserId = userId,
        };
        _db.Companies.Add(c);
        return c;
    }

    private Company Supplier(string name, MaterialCategory? sells = null, CompanyVerificationStatus status = CompanyVerificationStatus.Approved, string sector = "", int products = 1)
    {
        var c = Company(name, CompanyType.Supplier, status, sector);
        for (var i = 0; sells is not null && i < products; i++)
        {
            _db.CatalogProducts.Add(new CatalogProduct
            {
                Id = Guid.NewGuid(), CategoryId = sells.Id, UnitId = _unit.Id, SupplierCompanyId = c.Id,
                NameAr = "منتج", NameEn = "Product", UnitPrice = 10,
            });
        }
        return c;
    }

    private Rfq Rfq(MaterialCategory category)
    {
        var rfq = new Rfq
        {
            Id = Guid.NewGuid(), RfqNumber = "RFQ-R-" + Guid.NewGuid().ToString("N")[..6], BuyerCompanyId = _buyer.Id,
            Title = "Need", Status = RfqStatus.Published, ClosingDateUtc = DateTimeOffset.UtcNow.AddDays(3),
            DeliveryGovernorate = "Giza", DeliveryCity = "Giza", DeliveryAddress = "x",
        };
        _db.Rfqs.Add(rfq);
        _db.RfqItems.Add(new RfqItem { Id = Guid.NewGuid(), RfqId = rfq.Id, CategoryId = category.Id, MaterialName = "m", Quantity = 1, LineNumber = 1 });
        return rfq;
    }

    private Task<IReadOnlyList<Guid>> Route(Rfq rfq, int max = 50, Dictionary<string, string[]>? keywords = null)
    {
        _db.SaveChanges();
        var settings = new RoutingSettings { MaxSuppliersPerRfq = max };
        foreach (var kv in keywords ?? new() { ["TEXTILES"] = ["textile", "نسيج"], ["METALS"] = ["steel"] })
            settings.SectorKeywords[kv.Key] = kv.Value;
        return new RfqSupplierRouter(_db, Options.Create(settings), NullLogger<RfqSupplierRouter>.Instance).SelectSuppliersAsync(rfq.Id);
    }

    [Fact]
    public async Task SupplierFromAnotherSector_DoesNotReceive()
    {
        var cottonSupplier = Supplier("Cotton", _cotton);
        var steelSupplier = Supplier("Steel", _rebar, sector: "Metals & Steel");
        var rfq = Rfq(_cotton);

        var routed = await Route(rfq);

        Assert.Contains(cottonSupplier.Id, routed);
        Assert.DoesNotContain(steelSupplier.Id, routed);
    }

    [Theory]
    [InlineData(CompanyVerificationStatus.Pending)]
    [InlineData(CompanyVerificationStatus.UnderReview)]
    [InlineData(CompanyVerificationStatus.Rejected)]
    [InlineData(CompanyVerificationStatus.ChangesRequired)]
    public async Task UnverifiedSupplier_DoesNotReceive(CompanyVerificationStatus status)
    {
        var unverified = Supplier("Unverified", _cotton, status, sector: "Textiles");
        var rfq = Rfq(_cotton);

        var routed = await Route(rfq);

        Assert.DoesNotContain(unverified.Id, routed);
    }

    [Fact]
    public async Task BuyersAndInactiveSuppliers_DoNotReceive()
    {
        var otherBuyer = Company("Other buyer", CompanyType.Buyer, sector: "Textiles");
        var inactive = Supplier("Inactive", _cotton);
        inactive.IsActive = false;
        var rfq = Rfq(_cotton);

        var routed = await Route(rfq);

        Assert.DoesNotContain(otherBuyer.Id, routed);
        Assert.DoesNotContain(inactive.Id, routed);
        Assert.DoesNotContain(_buyer.Id, routed);
    }

    [Fact]
    public async Task ExactCategoryFirst_ThenSameSectorByProducts_ThenByDeclaredSector()
    {
        var declared = Supplier("Declared textiles", sells: null, sector: "Textiles & Industrial Fibers");
        var denimSeller = Supplier("Denim", _denim);
        var cottonSmall = Supplier("Cotton small", _cotton, products: 1);
        var cottonBig = Supplier("Cotton big", _cotton, products: 3);
        var rfq = Rfq(_cotton);

        var routed = await Route(rfq);

        Assert.Equal([cottonBig.Id, cottonSmall.Id, denimSeller.Id, declared.Id], routed);
    }

    [Fact]
    public async Task CapFromConfiguration_KeepsClosestMatches()
    {
        var exactA = Supplier("A", _cotton, products: 2);
        var exactB = Supplier("B", _cotton, products: 1);
        Supplier("Sector only", _denim);
        var rfq = Rfq(_cotton);

        var routed = await Route(rfq, max: 2);

        Assert.Equal([exactA.Id, exactB.Id], routed);
    }

    [Fact]
    public async Task NoKeywordsConfigured_DeclaredSectorAloneIsNotEnough()
    {
        var declared = Supplier("Declared", sells: null, sector: "Textiles");
        var rfq = Rfq(_cotton);

        var routed = await Route(rfq, keywords: []);

        Assert.DoesNotContain(declared.Id, routed);
    }

    [Fact]
    public async Task ArabicDeclaredSector_MatchesConfiguredKeyword()
    {
        var declared = Supplier("Arabic", sells: null, sector: "غزل ونسيج");
        var rfq = Rfq(_cotton);

        var routed = await Route(rfq);

        Assert.Contains(declared.Id, routed);
    }

    [Fact]
    public void DefaultCap_Is50()
    {
        Assert.Equal(50, new RoutingSettings().MaxSuppliersPerRfq);
    }
}
