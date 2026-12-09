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

/// <summary>Sector gate: a closed sector is never routed to suppliers; the admin opens/closes it as data.</summary>
public class SectorGateTests
{
    private readonly DealZoneDbContext _db = TestServiceKit.NewContext();
    private readonly MaterialCategory _textiles = Cat("TEXTILES");
    private readonly MaterialCategory _cotton;
    private readonly MaterialCategory _metals = Cat("METALS");
    private readonly MaterialCategory _rebar;
    private readonly UnitOfMeasure _unit = new() { Id = Guid.NewGuid(), Code = "m", NameAr = "متر", NameEn = "Metre" };
    private readonly Company _buyer;

    private static MaterialCategory Cat(string code, MaterialCategory? parent = null, bool open = true) =>
        new() { Id = Guid.NewGuid(), Code = code, NameAr = code, NameEn = code, ParentCategoryId = parent?.Id, IsOpen = open };

    public SectorGateTests()
    {
        _metals.IsOpen = false;
        _cotton = Cat("COTTON", _textiles);
        _rebar = Cat("REBAR", _metals);
        _db.AddRange(_textiles, _cotton, _metals, _rebar, _unit);
        _buyer = Company("Buyer", CompanyType.Buyer);
        _db.SaveChanges();
    }

    private Company Company(string name, CompanyType type)
    {
        var userId = Guid.NewGuid();
        _db.Users.Add(new User { Id = userId, Email = $"{Guid.NewGuid():N}@test.local", FullName = name });
        var c = new Company
        {
            Id = Guid.NewGuid(), LegalName = name, TradeName = name, CompanyType = type,
            VerificationStatus = CompanyVerificationStatus.Approved, Governorate = "Cairo", City = "Cairo", PrimaryContactUserId = userId,
        };
        _db.Companies.Add(c);
        return c;
    }

    private Company Supplier(string name, MaterialCategory sells)
    {
        var c = Company(name, CompanyType.Supplier);
        _db.CatalogProducts.Add(new CatalogProduct
        {
            Id = Guid.NewGuid(), CategoryId = sells.Id, UnitId = _unit.Id, SupplierCompanyId = c.Id,
            NameAr = "منتج", NameEn = "Product", UnitPrice = 10,
        });
        return c;
    }

    private Rfq Rfq(params MaterialCategory[] categories)
    {
        var rfq = new Rfq
        {
            Id = Guid.NewGuid(), RfqNumber = "RFQ-S-" + Guid.NewGuid().ToString("N")[..6], BuyerCompanyId = _buyer.Id,
            Title = "Need", Status = RfqStatus.Published, ClosingDateUtc = DateTimeOffset.UtcNow.AddDays(3),
            DeliveryGovernorate = "Giza", DeliveryCity = "Giza", DeliveryAddress = "x",
        };
        _db.Rfqs.Add(rfq);
        var line = 1;
        foreach (var c in categories)
            _db.RfqItems.Add(new RfqItem { Id = Guid.NewGuid(), RfqId = rfq.Id, CategoryId = c.Id, MaterialName = "m", Quantity = 1, LineNumber = line++ });
        return rfq;
    }

    private Task<IReadOnlyList<Guid>> Route(Rfq rfq)
    {
        _db.SaveChanges();
        return new RfqSupplierRouter(_db, Options.Create(new RoutingSettings { MaxSuppliersPerRfq = 50 }), NullLogger<RfqSupplierRouter>.Instance)
            .SelectSuppliersAsync(rfq.Id);
    }

    [Fact]
    public async Task RfqInClosedSector_IsNotRouted()
    {
        Supplier("Steel", _rebar);
        var routed = await Route(Rfq(_rebar));
        Assert.Empty(routed);
    }

    [Fact]
    public async Task RfqInOpenSector_StillRouted_AndNeverToClosedSectorSuppliers()
    {
        var cotton = Supplier("Cotton", _cotton);
        var steel = Supplier("Steel", _rebar);
        var routed = await Route(Rfq(_cotton));
        Assert.Contains(cotton.Id, routed);
        Assert.DoesNotContain(steel.Id, routed);
    }

    [Fact]
    public async Task MixedRfq_RoutesOnlyIntoTheOpenSector()
    {
        var cotton = Supplier("Cotton", _cotton);
        var steel = Supplier("Steel", _rebar);
        var routed = await Route(Rfq(_cotton, _rebar));
        Assert.Equal([cotton.Id], routed);
        Assert.DoesNotContain(steel.Id, routed);
    }

    [Fact]
    public async Task ClosedCategoryIds_CoverTheSectorAndItsChildren()
    {
        var closed = await SectorGate.ClosedCategoryIdsAsync(_db);
        Assert.Contains(_metals.Id, closed);
        Assert.Contains(_rebar.Id, closed);
        Assert.DoesNotContain(_textiles.Id, closed);
        Assert.DoesNotContain(_cotton.Id, closed);
    }

    [Fact]
    public void RfqClosedOnlyWhenNoCategoryIsInAnOpenSector()
    {
        var closed = new HashSet<Guid> { _metals.Id, _rebar.Id };
        Assert.True(SectorGate.IsRfqInClosedSector([_rebar.Id], closed));
        Assert.False(SectorGate.IsRfqInClosedSector([_rebar.Id, _cotton.Id], closed));
        Assert.False(SectorGate.IsRfqInClosedSector([], closed));
    }

    [Fact]
    public async Task Admin_OpensAndClosesSector_AsData_AndCountsDemand()
    {
        Rfq(_rebar); Rfq(_rebar);
        _db.SaveChanges();
        var svc = new SectorAdminService(_db, new FakeCurrentUser { Id = Guid.NewGuid() }, NullLogger<SectorAdminService>.Instance);

        var before = (await svc.ListAsync()).Single(s => s.Code == "METALS");
        Assert.False(before.IsOpen);
        Assert.Equal(2, before.RfqCount);
        Assert.Equal(1, before.DistinctBuyers);

        Assert.True((await svc.SetOpenAsync(_metals.Id, true)).IsOpen);
        Assert.Empty(await SectorGate.ClosedCategoryIdsAsync(_db));

        Assert.False((await svc.SetOpenAsync(_metals.Id, false)).IsOpen);
        Assert.Contains(_rebar.Id, await SectorGate.ClosedCategoryIdsAsync(_db));
    }

    [Fact]
    public async Task OnlyRootCategoriesAreSectors()
    {
        var svc = new SectorAdminService(_db, new FakeCurrentUser(), NullLogger<SectorAdminService>.Instance);
        await Assert.ThrowsAnyAsync<Exception>(() => svc.SetOpenAsync(_cotton.Id, false));
    }
}
