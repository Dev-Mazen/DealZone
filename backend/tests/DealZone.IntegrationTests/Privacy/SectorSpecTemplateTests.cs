using DealZone.Application.Common.Exceptions;
using DealZone.Application.Common.Interfaces;
using DealZone.Application.Rfqs.DTOs;
using DealZone.Domain.Catalog;
using DealZone.Domain.Companies;
using DealZone.Domain.Exceptions;
using DealZone.Domain.Identity;
using DealZone.Infrastructure.Persistence;
using DealZone.Infrastructure.Services;
using Microsoft.Extensions.Logging.Abstractions;

namespace DealZone.IntegrationTests.Privacy;

/// <summary>Per-sector spec templates: stored as data, open sectors only for the public, validated on the backend.</summary>
public class SectorSpecTemplateTests
{
    private readonly DealZoneDbContext _db = TestServiceKit.NewContext();
    private readonly MaterialCategory _textiles = Cat("TEXTILES", true);
    private readonly MaterialCategory _cotton;
    private readonly MaterialCategory _metals = Cat("METALS", false);
    private readonly User _user = new() { Id = Guid.NewGuid(), Email = "b@test.local", FullName = "Buyer" };
    private readonly Company _buyer;

    private sealed class SeqNumbers : IRfqNumberGenerator
    {
        public Task<string> NextRfqNumberAsync(DateTimeOffset date, CancellationToken cancellationToken = default)
            => Task.FromResult("RFQ-T-" + Guid.NewGuid().ToString("N")[..6]);
    }

    private static MaterialCategory Cat(string code, bool open, MaterialCategory? parent = null) => new()
    {
        Id = Guid.NewGuid(), Code = code, NameAr = code, NameEn = code, IsOpen = open, ParentCategoryId = parent?.Id,
        SpecTemplateJson = parent == null ? SpecTemplates.DefaultFor(code) : null,
    };

    public SectorSpecTemplateTests()
    {
        _cotton = Cat("COTTON", true, _textiles);
        _db.AddRange(_textiles, _cotton, _metals, _user);
        _buyer = new Company
        {
            Id = Guid.NewGuid(), LegalName = "Buyer Co", TradeName = "Buyer Co", CompanyType = CompanyType.Buyer,
            VerificationStatus = CompanyVerificationStatus.Approved, Governorate = "Cairo", City = "Cairo", PrimaryContactUserId = _user.Id,
        };
        _db.Companies.Add(_buyer);
        _db.CompanyMembers.Add(new CompanyMember { Id = Guid.NewGuid(), CompanyId = _buyer.Id, UserId = _user.Id, Role = CompanyRole.Owner, IsActive = true });
        _db.SaveChanges();
    }

    private RfqService Service() => new(
        _db, new FakeCurrentUser { Id = _user.Id }, TestServiceKit.NoOp<INotificationService>(), new FixedClock(),
        new SeqNumbers(), TestServiceKit.NoOp<IRfqSupplierRouter>(), NullLogger<RfqService>.Instance);

    private static Dictionary<string, string> GoodTextile() => new()
    {
        ["fabricType"] = "woven", ["material"] = "cotton", ["gsm"] = "180", ["width"] = "150", ["colour"] = "Navy", ["quantityUnit"] = "meter",
    };

    private Task<DealZone.Application.Rfqs.DTOs.RfqDetailResponse> Create(MaterialCategory category, Dictionary<string, string>? spec) =>
        Service().CreateRfqAsync(new CreateRfqRequest(
            "Need fabric", null, null, "Cairo", "Cairo", "x", new FixedClock().UtcNow.AddDays(5), null, null, null, null, false,
            [new CreateRfqItemRequest(category.Id, null, "Fabric", "free text", 100, null, null, null, spec)]));

    [Fact]
    public async Task Public_SeesOpenSectorTemplatesOnly_AdminSeesAll_WithBothLanguages()
    {
        var svc = new SectorSpecTemplateService(_db);
        var pub = await svc.ListAsync(includeClosed: false);
        Assert.Equal(["TEXTILES"], pub.Select(t => t.SectorCode));

        var admin = await svc.ListAsync(includeClosed: true);
        Assert.Contains(admin, t => t.SectorCode == "METALS" && !t.IsOpen);
        Assert.All(admin.SelectMany(t => t.Fields), f =>
        {
            Assert.False(string.IsNullOrWhiteSpace(f.LabelEn));
            Assert.Matches("[؀-ۿ]", f.LabelAr);
        });
        var textile = pub.Single().Fields.Select(f => f.Key);
        Assert.Equal(["fabricType", "material", "gsm", "width", "colour", "quantityUnit"], textile);
    }

    [Fact]
    public async Task ValidValues_AreStored_AndReturnedOnTheRfq()
    {
        var rfq = await Create(_cotton, GoodTextile());
        var values = rfq.Items.Single().SpecValues;
        Assert.NotNull(values);
        Assert.Equal("180", values!["gsm"]);
        Assert.Equal("meter", values["quantityUnit"]);
    }

    [Theory]
    [InlineData("gsm", "abc", ErrorCodes.RfqSpecInvalid)]
    [InlineData("width", "-5", ErrorCodes.RfqSpecInvalid)]
    [InlineData("quantityUnit", "ton", ErrorCodes.RfqSpecInvalid)]
    [InlineData("fabricType", null, ErrorCodes.RfqSpecRequired)]
    [InlineData("quantityUnit", "", ErrorCodes.RfqSpecRequired)]
    public async Task BadValues_AreRejected_WithACode(string key, string? value, string expectedCode)
    {
        var spec = GoodTextile();
        if (value is null) spec.Remove(key); else spec[key] = value;
        var ex = await Assert.ThrowsAsync<ValidationException>(() => Create(_cotton, spec));
        Assert.Equal(expectedCode, ex.ErrorCodes.Single().Value.Single());
    }

    [Theory]
    [InlineData("material")]
    [InlineData("gsm")]
    [InlineData("width")]
    [InlineData("colour")]
    public async Task OnlyFabricTypeAndQuantityUnitAreRequired_TheRestMayBeLeftOut(string key)
    {
        var spec = GoodTextile();
        spec.Remove(key);
        var rfq = await Create(_cotton, spec);
        Assert.DoesNotContain(key, rfq.Items.Single().SpecValues!.Keys);
    }

    [Fact]
    public async Task FabricTypeAndUnitOnly_IsEnough()
    {
        var rfq = await Create(_cotton, new Dictionary<string, string> { ["fabricType"] = "woven", ["quantityUnit"] = "kg" });
        Assert.Equal(2, rfq.Items.Single().SpecValues!.Count);
    }

    [Theory]
    [InlineData("gsm")]
    [InlineData("width")]
    [InlineData("colour")]
    public async Task NotSure_IsStored_AndShownToTheSupplierInBothLanguages(string key)
    {
        var spec = GoodTextile();
        spec[key] = SpecTemplates.Unsure;
        var rfq = await Create(_cotton, spec);
        Assert.Equal("unsure", rfq.Items.Single().SpecValues![key]);
        var shown = rfq.Items.Single().SpecDisplay!.Single(d => d.Key == key);
        Assert.Equal("Not sure", shown.ValueEn);
        Assert.Matches("[؀-ۿ]", shown.ValueAr);
    }

    [Fact]
    public async Task NotSure_IsNotAcceptedForTheRequiredQuantityUnit()
    {
        var spec = GoodTextile();
        spec["quantityUnit"] = SpecTemplates.Unsure;
        var ex = await Assert.ThrowsAsync<ValidationException>(() => Create(_cotton, spec));
        Assert.Equal(ErrorCodes.RfqSpecInvalid, ex.ErrorCodes.Single().Value.Single());
    }

    [Fact]
    public async Task SelectFields_AcceptOtherFreeText_OptionsNeverLockTheBuyer()
    {
        var spec = GoodTextile();
        spec["fabricType"] = "Jacquard";
        spec["material"] = "Linen";
        var rfq = await Create(_cotton, spec);
        Assert.Equal("Jacquard", rfq.Items.Single().SpecValues!["fabricType"]);
        Assert.Equal("Linen", rfq.Items.Single().SpecValues!["material"]);
    }

    [Fact]
    public void TextilesDefault_RequiresOnlyFabricTypeAndUnit()
    {
        var fields = SpecTemplates.Parse(SpecTemplates.DefaultFor("TEXTILES"));
        Assert.Equal(["fabricType", "quantityUnit"], fields.Where(f => f.Required).Select(f => f.Key));
    }

    [Fact]
    public void LegacyAllRequiredTextilesTemplate_IsRelaxed_ButAnEditedOneIsLeftAlone()
    {
        var relaxed = SpecTemplates.DefaultFor("TEXTILES");
        var legacy = SpecTemplates.Serialize(SpecTemplates.Parse(relaxed).Select(f => f with { Required = true }));
        Assert.Equal(relaxed, SpecTemplates.RelaxLegacyTextiles(legacy));

        var edited = SpecTemplates.Serialize(SpecTemplates.Parse(legacy).Where(f => f.Key != "gsm"));
        Assert.Equal(edited, SpecTemplates.RelaxLegacyTextiles(edited));
    }

    [Fact]
    public async Task RfqWithoutDeliveryAddressOrSpecificationsText_IsAccepted()
    {
        var rfq = await Service().CreateRfqAsync(new CreateRfqRequest(
            "Need fabric", null, null, "Cairo", "Cairo", null, new FixedClock().UtcNow.AddDays(5), null, null, null, null, false,
            [new CreateRfqItemRequest(_cotton.Id, null, "Woven cotton", null, 100, null, null, null, GoodTextile())]));
        Assert.Equal(string.Empty, rfq.DeliveryAddress);
        Assert.Equal(string.Empty, rfq.Items.Single().Specifications);
    }

    [Theory]
    [InlineData("meter", "m", "Metre")]
    [InlineData("kg", "kg", "Kilogram")]
    public async Task TemplateQuantityUnit_IsMappedToTheUnitRow_NotTheLegacyTonne(string templateValue, string code, string nameEn)
    {
        _db.UnitsOfMeasure.AddRange(
            new UnitOfMeasure { Code = "ton", NameAr = "طن", NameEn = "Metric Ton", IsActive = true },
            new UnitOfMeasure { Code = "kg", NameAr = "كيلوجرام", NameEn = "Kilogram", IsActive = true },
            new UnitOfMeasure { Code = "m", NameAr = "متر", NameEn = "Metre", IsActive = true });
        _db.SaveChanges();
        var spec = GoodTextile();
        spec["quantityUnit"] = templateValue;

        var rfq = await Create(_cotton, spec);
        var item = (await Service().GetRfqByIdAsync(rfq.Id)).Items.Single();
        Assert.NotNull(item.UnitOfMeasureId);
        Assert.Equal(code, item.UnitCode);
        Assert.Equal(nameEn, item.UnitNameEn);
        Assert.DoesNotContain("Ton", item.UnitNameEn, StringComparison.OrdinalIgnoreCase);
    }

    [Fact]
    public async Task OnlyQuantityUnit_NoUnitRow_StillShowsMetre_NeverTonne()
    {
        // no UnitOfMeasure rows at all: the display falls back to the template value, not the legacy enum
        var rfq = await Create(_cotton, GoodTextile());
        var item = (await Service().GetRfqByIdAsync(rfq.Id)).Items.Single();
        Assert.Equal("m", item.UnitCode);
        Assert.Equal("Metre", item.UnitNameEn);
        Assert.Equal("متر", item.UnitNameAr);
    }

    [Fact]
    public void QuantityUnitMapping_IsInOnePlace()
    {
        Assert.Equal("m", SpecTemplates.UnitCodeForTemplateValue("meter"));
        Assert.Equal("kg", SpecTemplates.UnitCodeForTemplateValue("kg"));
        Assert.Equal("ton", SpecTemplates.UnitCodeForTemplateValue("ton"));
        Assert.Null(SpecTemplates.UnitCodeForTemplateValue("bogus"));
        Assert.Null(SpecTemplates.UnitFromSpecValues(null));
        Assert.Null(SpecTemplates.UnitFromSpecValues("{\"gsm\":\"180\"}"));
    }

    [Fact]
    public async Task ClosedSector_UsesItsOwnTemplate_ValuesAreValidatedAndStored()
    {
        var rfq = await Create(_metals, new Dictionary<string, string> { ["form"] = "rebar", ["grade"] = "60", ["quantityUnit"] = "ton" });
        var values = rfq.Items.Single().SpecValues!;
        Assert.Equal("rebar", values["form"]);
        Assert.Equal("60", values["grade"]);
        Assert.True(rfq.SectorClosed);

        // a required field of the closed sector's template is still enforced
        await Assert.ThrowsAsync<ValidationException>(() => Create(_metals, new Dictionary<string, string> { ["grade"] = "60" }));
    }

    [Fact]
    public void MetalsAndFood_RequireOnlyTheMainFieldAndUnit_AndLegacyDraftsAreRelaxed()
    {
        foreach (var code in new[] { "METALS", "FOOD" })
        {
            var required = SpecTemplates.Parse(SpecTemplates.DefaultFor(code)).Where(f => f.Required).Select(f => f.Key).ToList();
            Assert.Equal(2, required.Count);
            Assert.Contains("quantityUnit", required);
        }
        var edited = "[{\"key\":\"x\",\"type\":\"text\",\"required\":true,\"labelEn\":\"X\",\"labelAr\":\"س\"}]";
        Assert.Equal(edited, SpecTemplates.RelaxLegacy("METALS", edited));
    }

    [Fact]
    public async Task SectorWithoutTemplate_AcceptsAnything()
    {
        _textiles.SpecTemplateJson = null;
        _db.SaveChanges();
        var rfq = await Create(_cotton, null);
        Assert.Null(rfq.Items.Single().SpecValues);
    }

    [Fact]
    public async Task DetailKeepsLabels_AfterTheSectorIsClosed_AndGenericWhenFieldIsGone()
    {
        var rfq = await Create(_cotton, GoodTextile());
        _textiles.IsOpen = false;
        _db.SaveChanges();

        var detail = await Service().GetRfqByIdAsync(rfq.Id);
        var display = detail.Items.Single().SpecDisplay!;
        var gsm = display.Single(d => d.Key == "gsm");
        Assert.Equal("Weight (GSM)", gsm.LabelEn);
        Assert.Matches("[؀-ۿ]", gsm.LabelAr);
        var unit = display.Single(d => d.Key == "quantityUnit");
        Assert.Equal("Metre", unit.ValueEn);
        Assert.Equal("متر", unit.ValueAr);

        // the template changed later: a removed field has no label (the UI shows a generic one, never the key)
        _textiles.SpecTemplateJson = SpecTemplates.Serialize(SpecTemplates.Parse(_textiles.SpecTemplateJson).Where(f => f.Key != "gsm"));
        _db.SaveChanges();
        var after = (await Service().GetRfqByIdAsync(rfq.Id)).Items.Single().SpecDisplay!;
        Assert.Null(after.Single(d => d.Key == "gsm").LabelEn);
        Assert.Equal("180", after.Single(d => d.Key == "gsm").Value);
    }

    [Fact]
    public async Task UnknownKeys_AreDropped()
    {
        var spec = GoodTextile();
        spec["hack"] = "x";
        var rfq = await Create(_cotton, spec);
        Assert.DoesNotContain("hack", rfq.Items.Single().SpecValues!.Keys);
    }
}
