using DealZone.Application.Common.Exceptions;
using DealZone.Application.Companies.DTOs;
using DealZone.Domain.Catalog;
using DealZone.Domain.Companies;
using DealZone.Domain.Identity;
using DealZone.Domain.Rfqs;
using DealZone.Infrastructure.Options;
using DealZone.Infrastructure.Persistence;
using DealZone.Infrastructure.Services;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging.Abstractions;
using Microsoft.Extensions.Options;

namespace DealZone.IntegrationTests.Privacy;

/// <summary>
/// Phase 3.5: companies of a closed sector are registered and kept (with consent to be told when it opens),
/// counted for the Stage-Gate, and never receive RFQs.
/// </summary>
public class ClosedSectorWaitingTests
{
    private readonly DealZoneDbContext _db = TestServiceKit.NewContext();
    private readonly MaterialCategory _textiles = Cat("TEXTILES", true);
    private readonly MaterialCategory _metals = Cat("METALS", false);
    private readonly MaterialCategory _food = Cat("FOOD", false);
    private readonly MaterialCategory _cotton;
    private readonly UnitOfMeasure _unit = new() { Id = Guid.NewGuid(), Code = "m", NameAr = "متر", NameEn = "Metre" };
    private readonly RoutingSettings _routing = new();

    private static MaterialCategory Cat(string code, bool open, MaterialCategory? parent = null) =>
        new() { Id = Guid.NewGuid(), Code = code, NameAr = code, NameEn = code, IsOpen = open, ParentCategoryId = parent?.Id };

    public ClosedSectorWaitingTests()
    {
        _cotton = Cat("COTTON", true, _textiles);
        _db.AddRange(_textiles, _metals, _food, _cotton, _unit);
        _routing.SectorKeywords["TEXTILES"] = ["textile"];
        _routing.SectorKeywords["METALS"] = ["metal", "steel"];
        _routing.SectorKeywords["FOOD"] = ["food"];
        _db.SaveChanges();
    }

    private CreateCompanyRequest Request(MaterialCategory? sector, string type, bool consent, string? industry = null) => new(
        "Legal " + Guid.NewGuid().ToString("N")[..4], "Trade", industry ?? sector?.NameEn ?? "x", "Cairo", "Cairo", null, null, null, null,
        $"{Guid.NewGuid():N}@test.local", "01012345678", "Some address 1", null, null, type, sector?.Id, consent);

    private async Task<Company> Register(MaterialCategory? sector, string type, bool consent)
    {
        var user = new User { Id = Guid.NewGuid(), Email = $"{Guid.NewGuid():N}@test.local", FullName = "Owner" };
        _db.Users.Add(user);
        await _db.SaveChangesAsync();
        var svc = new CompanyService(_db, new FakeCurrentUser { Id = user.Id }, new FixedClock(), TestServiceKit.NoOp<DealZone.Application.Common.Interfaces.ICurrentCompanyContext>(), Options.Create(_routing));
        var response = await svc.CreateCompanyAsync(Request(sector, type, consent));
        return await _db.Companies.AsNoTracking().SingleAsync(c => c.Id == response.Id);
    }

    [Theory]
    [InlineData("Supplier")]
    [InlineData("Buyer")]
    public async Task ClosedSector_IsSelectableAndStored_WithConsentAndTime(string type)
    {
        var company = await Register(_metals, type, consent: true);

        Assert.Equal(_metals.Id, company.SectorId);
        Assert.True(company.NotifyOnSectorOpen);
        Assert.Equal(new FixedClock().UtcNow, company.NotifyConsentAtUtc);
    }

    [Fact]
    public async Task ClosedSector_WithoutConsent_IsStoredButNoConsentIsRecorded()
    {
        var company = await Register(_food, "Buyer", consent: false);

        Assert.Equal(_food.Id, company.SectorId);
        Assert.False(company.NotifyOnSectorOpen);
        Assert.Null(company.NotifyConsentAtUtc);
    }

    [Fact]
    public async Task OpenSector_NeverStoresConsent_EvenIfTheBoxWasSent()
    {
        var company = await Register(_textiles, "Supplier", consent: true);

        Assert.Equal(_textiles.Id, company.SectorId);
        Assert.False(company.NotifyOnSectorOpen);
        Assert.Null(company.NotifyConsentAtUtc);
    }

    [Fact]
    public async Task UnknownOrNonRootSector_IsRejectedWithACode()
    {
        var bogus = Cat("NOPE", false);
        var ex = await Assert.ThrowsAsync<ValidationException>(() => Register(bogus, "Buyer", true));
        Assert.Contains("sector.invalid", ex.ErrorCodes.SelectMany(kv => kv.Value));

        await Assert.ThrowsAsync<ValidationException>(() => Register(_cotton, "Buyer", true));
    }

    [Fact]
    public async Task NotifierQuery_FindsCompaniesWaitingForASectorWithConsent()
    {
        var consented = await Register(_metals, "Supplier", true);
        await Register(_metals, "Buyer", false);
        await Register(_food, "Buyer", true);

        var ids = await _db.Companies
            .Where(c => c.SectorId == _metals.Id && c.NotifyConsentAtUtc != null)
            .Select(c => c.Id).ToListAsync();

        Assert.Equal([consented.Id], ids);
    }

    [Fact]
    public async Task Admin_SeesWaitingBuyersAndSuppliers_PerSector_WithAndWithoutConsent()
    {
        await Register(_metals, "Buyer", true);
        await Register(_metals, "Buyer", false);
        await Register(_metals, "Supplier", true);
        await Register(_food, "Supplier", false);
        await Register(_textiles, "Buyer", false);
        // an older row without SectorId is matched by its declared industry
        _db.Companies.Add(new Company
        {
            Id = Guid.NewGuid(), LegalName = "Old", TradeName = "Old", CompanyType = CompanyType.Supplier, IndustrySector = "Metals & Steel",
            Governorate = "Cairo", City = "Cairo", PrimaryContactUserId = Guid.NewGuid(),
        });
        // declared in both a closed and an open sector: it is not waiting
        _db.Companies.Add(new Company
        {
            Id = Guid.NewGuid(), LegalName = "Both", TradeName = "Both", CompanyType = CompanyType.Supplier, IndustrySector = "Textiles & Food",
            Governorate = "Cairo", City = "Cairo", PrimaryContactUserId = Guid.NewGuid(),
        });
        await _db.SaveChangesAsync();

        var admin = new SectorAdminService(_db, new FakeCurrentUser { Id = Guid.NewGuid() }, NullLogger<SectorAdminService>.Instance, Options.Create(_routing));
        var rows = await admin.ListAsync();

        var metals = rows.Single(r => r.Code == "METALS").Waiting!;
        Assert.Equal(new(2, 1, 2, 1), metals);
        var food = rows.Single(r => r.Code == "FOOD").Waiting!;
        Assert.Equal(new(0, 0, 1, 0), food);
        Assert.Equal(1, rows.Single(r => r.Code == "TEXTILES").Waiting!.Buyers);
    }

    [Fact]
    public async Task ClosedSectorSupplier_GetsNoRfqs_EvenForItsOwnClosedSector()
    {
        var steel = await Register(_metals, "Supplier", true);
        steel = await Approve(steel);
        var buyer = await Register(_textiles, "Buyer", false);
        var textileRfq = NewRfq(buyer, _cotton);
        var metalsRfq = NewRfq(buyer, _metals);
        await _db.SaveChangesAsync();

        var router = new RfqSupplierRouter(_db, Options.Create(_routing), NullLogger<RfqSupplierRouter>.Instance);

        Assert.DoesNotContain(steel.Id, await router.SelectSuppliersAsync(textileRfq.Id));
        Assert.Empty(await router.SelectSuppliersAsync(metalsRfq.Id));
    }

    private async Task<Company> Approve(Company c)
    {
        var tracked = await _db.Companies.SingleAsync(x => x.Id == c.Id);
        tracked.VerificationStatus = CompanyVerificationStatus.Approved;
        await _db.SaveChangesAsync();
        return tracked;
    }

    private Rfq NewRfq(Company buyer, MaterialCategory category)
    {
        var rfq = new Rfq
        {
            Id = Guid.NewGuid(), RfqNumber = "RFQ-W-" + Guid.NewGuid().ToString("N")[..6], BuyerCompanyId = buyer.Id,
            Title = "Need", Status = RfqStatus.Published, ClosingDateUtc = DateTimeOffset.UtcNow.AddDays(3),
            DeliveryGovernorate = "Giza", DeliveryCity = "Giza", DeliveryAddress = "x",
        };
        _db.Rfqs.Add(rfq);
        _db.RfqItems.Add(new RfqItem { Id = Guid.NewGuid(), RfqId = rfq.Id, CategoryId = category.Id, MaterialName = "m", Quantity = 1, LineNumber = 1 });
        return rfq;
    }
}
