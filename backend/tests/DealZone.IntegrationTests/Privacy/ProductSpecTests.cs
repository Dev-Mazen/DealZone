using DealZone.Application.Catalog.DTOs;
using DealZone.Domain.Catalog;
using DealZone.Domain.Companies;
using DealZone.Application.Common.Exceptions;
using DealZone.Domain.Exceptions;
using DealZone.Domain.Identity;
using DealZone.Infrastructure.Persistence;
using DealZone.Infrastructure.Services;
using Microsoft.Extensions.Logging.Abstractions;

namespace DealZone.IntegrationTests.Privacy;

/// <summary>Round two C: products carry sector-template values, and the marketplace filters by fabric material and GSM.</summary>
public class ProductSpecTests
{
    private readonly DealZoneDbContext _db = TestServiceKit.NewContext();
    private readonly MaterialCategory _textiles;
    private readonly UnitOfMeasure _unit = new() { Id = Guid.NewGuid(), Code = "m", NameAr = "متر", NameEn = "Metre" };
    private readonly Company _supplier;
    private readonly User _user;

    public ProductSpecTests()
    {
        _textiles = new MaterialCategory
        {
            Id = Guid.NewGuid(), Code = "TEXTILES", NameAr = "منسوجات", NameEn = "Textiles", IsOpen = true, IsActive = true,
            SpecTemplateJson = SpecTemplates.DefaultFor("TEXTILES"),
        };
        _user = new User { Id = Guid.NewGuid(), Email = "s@test.local", FullName = "S", PhoneNumber = "01012345678", PreferredLanguage = "en" };
        _supplier = new Company
        {
            Id = Guid.NewGuid(), LegalName = "Sup", TradeName = "Sup", CompanyType = CompanyType.Supplier, IndustrySector = "Textiles",
            VerificationStatus = CompanyVerificationStatus.Approved, Governorate = "Cairo", City = "Cairo", PrimaryContactUserId = _user.Id,
        };
        _db.AddRange(_textiles, _unit, _user, _supplier);
        _db.CompanyMembers.Add(new CompanyMember { Id = Guid.NewGuid(), CompanyId = _supplier.Id, UserId = _user.Id, Role = CompanyRole.Owner, IsActive = true });
        _db.SaveChanges();
    }

    private CatalogService Catalog() => new(_db, new FakeCurrentUser { Id = _user.Id },
        new Microsoft.Extensions.Configuration.ConfigurationBuilder().Build(), NullLogger<CatalogService>.Instance);

    private static CreateCatalogProductRequest Req(string name, IReadOnlyDictionary<string, string>? spec, Guid categoryId, Guid unitId) =>
        new(categoryId, null, null, name, null, null, null, "text spec", 1, 10m, "EGP", "m", 100m, 1m, 7, null, unitId, spec);

    private static Dictionary<string, string> Spec(string material, string gsm) =>
        new() { ["fabricType"] = "woven", ["material"] = material, ["gsm"] = gsm };

    [Fact]
    public async Task NewProduct_StoresTemplateValues_AndReturnsThem()
    {
        var created = await Catalog().CreateProductAsync(Req("قطن", Spec("cotton", "150"), _textiles.Id, _unit.Id));
        Assert.Equal("cotton", created.SpecValues!["material"]);
        Assert.Equal("150", created.SpecValues["gsm"]);
        Assert.DoesNotContain("quantityUnit", created.SpecValues.Keys);
        Assert.Equal("text spec", created.Specifications); // the old text field is untouched
    }

    [Fact]
    public async Task ProductWithoutValues_StillWorks_LikeOlderProducts()
    {
        var created = await Catalog().CreateProductAsync(Req("قديم", null, _textiles.Id, _unit.Id));
        Assert.Null(created.SpecValues);
    }

    [Fact]
    public async Task RequiredTemplateField_IsEnforced_WhenValuesAreSent()
    {
        var ex = await Assert.ThrowsAsync<ValidationException>(() =>
            Catalog().CreateProductAsync(Req("x", new Dictionary<string, string> { ["gsm"] = "150" }, _textiles.Id, _unit.Id)));
        Assert.Contains(ErrorCodes.RfqSpecRequired, ex.ErrorCodes.SelectMany(e => e.Value));
    }

    [Fact]
    public async Task InvalidNumber_IsRejected_AndUnknownKeysAreDropped()
    {
        var bad = Spec("cotton", "-5");
        await Assert.ThrowsAsync<ValidationException>(() => Catalog().CreateProductAsync(Req("x", bad, _textiles.Id, _unit.Id)));

        var withExtra = Spec("cotton", "150");
        withExtra["hack"] = "1";
        var ok = await Catalog().CreateProductAsync(Req("y", withExtra, _textiles.Id, _unit.Id));
        Assert.DoesNotContain("hack", ok.SpecValues!.Keys);
    }

    [Fact]
    public async Task Update_KeepsValuesWhenOmitted_AndReplacesWhenSent()
    {
        var created = await Catalog().CreateProductAsync(Req("قطن", Spec("cotton", "150"), _textiles.Id, _unit.Id));
        UpdateCatalogProductRequest Upd(IReadOnlyDictionary<string, string>? spec) =>
            new("قطن", null, null, null, null, 1, 10m, "EGP", "m", 100m, 1m, 7, null, true, _unit.Id, spec);

        var kept = await Catalog().UpdateProductAsync(created.Id, Upd(null));
        Assert.Equal("150", kept.SpecValues!["gsm"]);

        var changed = await Catalog().UpdateProductAsync(created.Id, Upd(Spec("polyester", "200")));
        Assert.Equal("polyester", changed.SpecValues!["material"]);

        var cleared = await Catalog().UpdateProductAsync(created.Id, Upd(new Dictionary<string, string>()));
        Assert.Null(cleared.SpecValues);
    }

    [Fact]
    public async Task Update_WithIsActiveTrue_RestoresAnArchivedProduct()
    {
        var cat = Catalog();
        var created = await cat.CreateProductAsync(Req("قطن", Spec("cotton", "150"), _textiles.Id, _unit.Id));
        await cat.DeleteProductAsync(created.Id);
        Assert.DoesNotContain(created.Id, (await cat.GetProductsAsync(new CatalogProductFilter())).Items.Select(p => p.Id));

        var restored = await cat.UpdateProductAsync(created.Id,
            new("قطن", null, null, null, null, 1, 10m, "EGP", "m", 100m, 1m, 7, null, true, _unit.Id, null));

        Assert.True(restored.IsActive);
        Assert.Contains(created.Id, (await cat.GetProductsAsync(new CatalogProductFilter())).Items.Select(p => p.Id));
    }

    [Fact]
    public async Task Marketplace_FiltersByMaterial_AndGsmRange_AndSkipsProductsWithoutValues()
    {
        var cat = Catalog();
        var light = await cat.CreateProductAsync(Req("light cotton", Spec("cotton", "100"), _textiles.Id, _unit.Id));
        var heavy = await cat.CreateProductAsync(Req("heavy cotton", Spec("cotton", "300"), _textiles.Id, _unit.Id));
        var poly = await cat.CreateProductAsync(Req("poly", Spec("polyester", "150"), _textiles.Id, _unit.Id));
        var legacy = await cat.CreateProductAsync(Req("legacy", null, _textiles.Id, _unit.Id));

        async Task<List<Guid>> Ids(CatalogProductFilter f) => (await cat.GetProductsAsync(f)).Items.Select(p => p.Id).ToList();

        Assert.Equal(4, (await cat.GetProductsAsync(new CatalogProductFilter())).TotalCount);
        Assert.Equal(new[] { light.Id, heavy.Id }.Order(), (await Ids(new CatalogProductFilter(SpecMaterial: "cotton"))).Order());
        Assert.Equal([poly.Id], await Ids(new CatalogProductFilter(SpecMaterial: "polyester")));
        Assert.Equal([heavy.Id], await Ids(new CatalogProductFilter(GsmMin: 200m)));
        Assert.Equal(new[] { light.Id, poly.Id }.Order(), (await Ids(new CatalogProductFilter(GsmMax: 150m))).Order());
        Assert.Equal([poly.Id], await Ids(new CatalogProductFilter(SpecMaterial: "polyester", GsmMin: 100m, GsmMax: 200m)));
        Assert.DoesNotContain(legacy.Id, await Ids(new CatalogProductFilter(GsmMin: 1m)));
        Assert.Empty(await Ids(new CatalogProductFilter(SpecMaterial: "silk")));
    }
}
