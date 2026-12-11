using DealZone.Api.Controllers;
using DealZone.Application.Catalog.DTOs;
using DealZone.Application.Common.Exceptions;
using DealZone.Application.Common.Interfaces;
using DealZone.Application.Offers.DTOs;
using DealZone.Application.Rfqs.DTOs;
using DealZone.Domain.Catalog;
using DealZone.Domain.Companies;
using DealZone.Domain.Exceptions;
using DealZone.Domain.Identity;
using DealZone.Domain.Notifications;
using DealZone.Domain.Offers;
using DealZone.Domain.Purchasing;
using DealZone.Domain.Rfqs;
using DealZone.Infrastructure.Persistence;
using DealZone.Infrastructure.Services;
using Microsoft.AspNetCore.Http;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging.Abstractions;
using Microsoft.Extensions.Primitives;

namespace DealZone.IntegrationTests.Privacy;

/// <summary>
/// Phase A: the platform is sector-agnostic. Template wording and filterable flags are data; filters are generic;
/// a company with a sector can only use categories of that sector; opening / closing behaves the same for every sector.
/// </summary>
public class SectorAgnosticTests
{
    private readonly DealZoneDbContext _db = TestServiceKit.NewContext();
    private readonly MaterialCategory _textiles = Root("TEXTILES", true);
    private readonly MaterialCategory _metals = Root("METALS", false);
    private readonly MaterialCategory _rebar;
    private readonly UnitOfMeasure _unit = new() { Id = Guid.NewGuid(), Code = "ton", NameAr = "طن", NameEn = "Ton" };
    private readonly FakeCurrentUser _admin = new() { Id = Guid.NewGuid(), Email = "admin@test.local", IsSystemAdmin = true };

    private static MaterialCategory Root(string code, bool open) => new()
    {
        Id = Guid.NewGuid(), Code = code, NameAr = code, NameEn = code, IsOpen = open, IsActive = true,
        SpecTemplateJson = SpecTemplates.DefaultFor(code),
    };

    public SectorAgnosticTests()
    {
        _rebar = new MaterialCategory { Id = Guid.NewGuid(), Code = "REBAR", NameAr = "حديد", NameEn = "Rebar", IsOpen = false, IsActive = true, ParentCategoryId = _metals.Id };
        _db.AddRange(_textiles, _metals, _rebar, _unit);
        _db.SaveChanges();
    }

    private (Company company, User user) AddCompany(CompanyType type, Guid? sectorId, bool consent = true,
        CompanyVerificationStatus status = CompanyVerificationStatus.Approved, string name = "Co")
    {
        var user = new User { Id = Guid.NewGuid(), Email = $"{Guid.NewGuid():N}@test.local", FullName = name + " Owner", PhoneNumber = "01012345678", PreferredLanguage = "en" };
        var company = new Company
        {
            Id = Guid.NewGuid(), LegalName = name, TradeName = name, CompanyType = type, IndustrySector = "x",
            VerificationStatus = status, Governorate = "Cairo", City = "Cairo", PrimaryContactUserId = user.Id, SectorId = sectorId,
            NotifyOnSectorOpen = consent, NotifyConsentAtUtc = consent ? DateTimeOffset.UtcNow : null,
        };
        _db.Users.Add(user);
        _db.Companies.Add(company);
        _db.CompanyMembers.Add(new CompanyMember { Id = Guid.NewGuid(), CompanyId = company.Id, UserId = user.Id, Role = CompanyRole.Owner, IsActive = true });
        _db.SaveChanges();
        return (company, user);
    }

    private NotificationService Notifier() =>
        new(_db, _admin, new FixedClock(), NullLogger<NotificationService>.Instance, TestServiceKit.NoOp<IEmailOutboxEnqueuer>());

    private SectorAdminService Admin() => new(_db, _admin, NullLogger<SectorAdminService>.Instance, null, Notifier());

    private CatalogService Catalog(User user) => new(_db, new FakeCurrentUser { Id = user.Id },
        new Microsoft.Extensions.Configuration.ConfigurationBuilder().Build(), NullLogger<CatalogService>.Instance);

    private static CreateCatalogProductRequest Req(string name, Guid categoryId, Guid unitId, IReadOnlyDictionary<string, string>? spec = null) =>
        new(categoryId, null, null, name, null, null, null, null, 1, 10m, "EGP", "ton", 100m, 1m, 7, null, unitId, spec);

    // ---------------------------------------------------------------- template data

    [Fact]
    public void SeededTemplates_CarryWordingForEverySector_AndFilterableFlags()
    {
        foreach (var code in new[] { "TEXTILES", "METALS", "FOOD" })
        {
            var json = SpecTemplates.DefaultFor(code);
            var w = SpecTemplates.ParseWording(json);
            Assert.NotNull(w);
            Assert.False(string.IsNullOrWhiteSpace(w!.ItemNounAr));
            Assert.False(string.IsNullOrWhiteSpace(w.ItemNounEn));
            Assert.False(string.IsNullOrWhiteSpace(w.NamePlaceholderAr));
            Assert.False(string.IsNullOrWhiteSpace(w.NamePlaceholderEn));
            Assert.Contains(SpecTemplates.Parse(json), f => f.Filterable);
        }
        Assert.Equal(["gsm", "material"], SpecTemplates.Parse(SpecTemplates.DefaultFor("TEXTILES")).Where(f => f.Filterable).Select(f => f.Key).Order());
        // a seeded metals template mentions nothing about fabric
        Assert.DoesNotContain("قماش", SpecTemplates.DefaultFor("METALS"));
    }

    [Fact]
    public void Enrich_AddsWordingAndFilterable_WithoutChangingAnyExistingField()
    {
        // the stored shape before wording existed: a bare array, no filterable flag
        var legacy = SpecTemplates.Serialize(SpecTemplates.Parse(SpecTemplates.DefaultFor("TEXTILES")).Select(f => f with { Filterable = false }));
        var before = SpecTemplates.Parse(legacy);

        var enriched = SpecTemplates.Enrich("TEXTILES", legacy)!;
        var after = SpecTemplates.Parse(enriched);

        Assert.NotNull(SpecTemplates.ParseWording(enriched));
        Assert.Equal(before.Select(f => (f.Key, f.Type, f.Required, f.LabelEn, f.LabelAr)), after.Select(f => (f.Key, f.Type, f.Required, f.LabelEn, f.LabelAr)));
        for (var i = 0; i < before.Count; i++)
            Assert.Equal(before[i].Options, after[i].Options);       // stored product / RFQ values still map to the same options
        Assert.Equal(["gsm", "material"], after.Where(f => f.Filterable).Select(f => f.Key).Order());
        Assert.Equal(enriched, SpecTemplates.Enrich("TEXTILES", enriched)); // idempotent
    }

    [Fact]
    public void Enrich_KeepsAnAdminEditedTemplate_AndNeverReAddsARemovedField()
    {
        var edited = SpecTemplates.Serialize(SpecTemplates.Parse(SpecTemplates.DefaultFor("TEXTILES")).Where(f => f.Key != "gsm").Select(f => f with { Filterable = false }));
        var enriched = SpecTemplates.Enrich("TEXTILES", edited)!;
        Assert.DoesNotContain(SpecTemplates.Parse(enriched), f => f.Key == "gsm");
        Assert.Equal(SpecTemplates.Parse(edited).Select(f => f.Key), SpecTemplates.Parse(enriched).Select(f => f.Key));
        // an unknown sector and an empty template are returned as they are
        Assert.Equal(edited, SpecTemplates.Enrich("PLASTICS", edited));
        Assert.Null(SpecTemplates.Enrich("TEXTILES", null));
    }

    [Fact]
    public async Task TemplateList_ReturnsTheWording_ForOpenAndClosedSectors()
    {
        var list = await new SectorSpecTemplateService(_db).ListAsync(includeClosed: true);
        var metals = Assert.Single(list, t => t.SectorCode == "METALS");
        Assert.NotNull(metals.Wording);
        Assert.Contains(metals.Fields, f => f.Key == "form" && f.Filterable);
        Assert.Single(await new SectorSpecTemplateService(_db).ListAsync(includeClosed: false));
    }

    // ---------------------------------------------------------------- generic marketplace filter

    [Fact]
    public async Task GenericSpecFilter_WorksForAnyFilterableKey_AndTheOldNamesAreAliases()
    {
        _metals.IsOpen = true;
        _db.SaveChanges();
        var (supplier, user) = AddCompany(CompanyType.Supplier, null, name: "Sup");
        var cat = Catalog(user);
        var rebar = await cat.CreateProductAsync(Req("rebar 12", _metals.Id, _unit.Id, new Dictionary<string, string> { ["form"] = "rebar", ["size"] = "12" }));
        var sheet = await cat.CreateProductAsync(Req("sheet 3", _metals.Id, _unit.Id, new Dictionary<string, string> { ["form"] = "sheet", ["size"] = "3" }));
        var plain = await cat.CreateProductAsync(Req("no values", _metals.Id, _unit.Id));
        _ = supplier;

        async Task<List<Guid>> Ids(params SpecFilterCriterion[] c) =>
            (await cat.GetProductsAsync(new CatalogProductFilter(Spec: c))).Items.Select(p => p.Id).ToList();

        Assert.Equal([rebar.Id], await Ids(new SpecFilterCriterion("form", "rebar")));
        Assert.Equal([sheet.Id], await Ids(new SpecFilterCriterion("size", null, null, 5)));
        Assert.Equal([rebar.Id], await Ids(new SpecFilterCriterion("size", null, 10)));
        Assert.Equal([rebar.Id], await Ids(new SpecFilterCriterion("form", "REBAR"), new SpecFilterCriterion("size", null, 10, 20)));
        Assert.Empty(await Ids(new SpecFilterCriterion("form", "rebar"), new SpecFilterCriterion("size", null, null, 5)));
        Assert.DoesNotContain(plain.Id, await Ids(new SpecFilterCriterion("size", null, 1)));
        Assert.Equal(3, (await cat.GetProductsAsync(new CatalogProductFilter())).TotalCount);

        // the old names behave exactly like their generic form
        var legacy = new CatalogProductFilter(SpecMaterial: "cotton", GsmMin: 100, GsmMax: 200).AllSpecCriteria();
        Assert.Contains(new SpecFilterCriterion("material", "cotton"), legacy);
        Assert.Contains(new SpecFilterCriterion("gsm", null, 100, 200), legacy);
    }

    [Fact]
    public void QueryString_IsParsedIntoSpecCriteria()
    {
        var query = new QueryCollection(new Dictionary<string, StringValues>
        {
            ["spec.form"] = "rebar", ["spec.size.min"] = "10", ["spec.size.max"] = "20", ["spec.empty"] = "", ["other"] = "x", ["spec."] = "y",
        });
        var parsed = CatalogController.ParseSpecFilters(query);
        Assert.Contains(new SpecFilterCriterion("form", "rebar"), parsed);
        Assert.Contains(new SpecFilterCriterion("size", null, 10, 20), parsed);
        Assert.Equal(2, parsed.Count);
    }

    // ---------------------------------------------------------------- category must be in the company's sector

    [Fact]
    public async Task Product_InAnotherSector_IsRefusedWithACode_ButTheOwnSectorAndSubCategoriesWork()
    {
        var (_, user) = AddCompany(CompanyType.Supplier, _metals.Id);
        var cat = Catalog(user);

        var ex = await Assert.ThrowsAsync<ValidationException>(() => cat.CreateProductAsync(Req("cotton", _textiles.Id, _unit.Id)));
        Assert.Contains(ErrorCodes.CategoryOutsideCompanySector, ex.ErrorCodes.SelectMany(e => e.Value));

        Assert.NotNull(await cat.CreateProductAsync(Req("rebar", _metals.Id, _unit.Id)));
        Assert.NotNull(await cat.CreateProductAsync(Req("rebar in sub-category", _rebar.Id, _unit.Id)));
    }

    [Fact]
    public async Task CompanyWithNoSector_IsNotRestricted()
    {
        var (_, user) = AddCompany(CompanyType.Supplier, null);
        Assert.NotNull(await Catalog(user).CreateProductAsync(Req("cotton", _textiles.Id, _unit.Id)));
    }

    [Fact]
    public async Task Rfq_ItemInAnotherSector_IsRefusedWithACode()
    {
        var (_, user) = AddCompany(CompanyType.Buyer, _textiles.Id);
        var rfqs = new RfqService(_db, new FakeCurrentUser { Id = user.Id }, TestServiceKit.NoOp<INotificationService>(), new FixedClock(),
            TestServiceKit.NoOp<IRfqNumberGenerator>(), TestServiceKit.NoOp<IRfqSupplierRouter>(), NullLogger<RfqService>.Instance);

        var ex = await Assert.ThrowsAsync<ValidationException>(() => rfqs.CreateRfqAsync(new CreateRfqRequest(
            "Need rebar", null, null, "Giza", "Giza", "street", new FixedClock().UtcNow.AddDays(5), null, null, null, null, true,
            [new CreateRfqItemRequest(_metals.Id, null, "Rebar", "x", 5, null, null, null, new Dictionary<string, string> { ["form"] = "rebar", ["quantityUnit"] = "ton" })])));
        Assert.Contains(ErrorCodes.CategoryOutsideCompanySector, ex.ErrorCodes.SelectMany(e => e.Value));
    }

    // ---------------------------------------------------------------- opening notices: verified vs unverified

    [Fact]
    public async Task Opening_TellsUnverifiedCompaniesToFinishVerification_AndVerifiedOnesTheNormalNotice()
    {
        var (_, verifiedSupplier) = AddCompany(CompanyType.Supplier, _metals.Id, name: "V");
        var (_, unverifiedSupplier) = AddCompany(CompanyType.Supplier, _metals.Id, status: CompanyVerificationStatus.Pending, name: "U");
        var (_, unverifiedBuyer) = AddCompany(CompanyType.Buyer, _metals.Id, status: CompanyVerificationStatus.Pending, name: "UB");
        var (_, noConsent) = AddCompany(CompanyType.Supplier, _metals.Id, consent: false, status: CompanyVerificationStatus.Pending, name: "NC");

        await Admin().SetOpenAsync(_metals.Id, true);

        async Task<Notification?> Of(User u) => await _db.Notifications.AsNoTracking().SingleOrDefaultAsync(n => n.UserId == u.Id && n.Type == NotificationType.SectorOpened);
        Assert.Equal("notif.sectorOpened.supplier", (await Of(verifiedSupplier))!.TemplateKey);
        var us = (await Of(unverifiedSupplier))!;
        Assert.Equal("notif.sectorOpened.supplier.unverified", us.TemplateKey);
        Assert.Equal("SectorVerification", us.RelatedEntityType);          // the e-mail links to /onboarding/verification
        Assert.Equal("notif.sectorOpened.buyer.unverified", (await Of(unverifiedBuyer))!.TemplateKey);
        Assert.Null(await Of(noConsent));                                  // Law 151/2020: no consent, no notice

        // both languages exist and the unverified text asks for verification
        foreach (var key in new[] { "notif.sectorOpened.supplier.unverified", "notif.sectorOpened.buyer.unverified" })
        foreach (var lang in new[] { "ar", "en" })
        {
            var args = new Dictionary<string, string> { ["sector.ar"] = "معادن", ["sector.en"] = "Metals" };
            Assert.False(string.IsNullOrWhiteSpace(DealZone.Application.Common.Localization.BackendText.Get(key + ".title", lang, args)));
            Assert.False(string.IsNullOrWhiteSpace(DealZone.Application.Common.Localization.BackendText.Get(key + ".message", lang, args)));
        }
    }

    [Fact]
    public async Task CloseAndReopen_NeverRepeatsTheNotice_ForVerifiedOrUnverified()
    {
        AddCompany(CompanyType.Supplier, _metals.Id, name: "V");
        AddCompany(CompanyType.Supplier, _metals.Id, status: CompanyVerificationStatus.Pending, name: "U");

        for (var i = 0; i < 3; i++)
        {
            await Admin().SetOpenAsync(_metals.Id, true);
            await Admin().SetOpenAsync(_metals.Id, false);
        }

        Assert.Equal(2, await _db.Notifications.CountAsync(n => n.Type == NotificationType.SectorOpened));
        Assert.Equal(2, await _db.SectorOpenNotices.CountAsync());
    }

    // ---------------------------------------------------------------- closing again = back to waiting

    [Fact]
    public async Task Closing_HidesTheProductsAgain_AndNewDemandIsStoredNotRouted()
    {
        var (_, user) = AddCompany(CompanyType.Supplier, _metals.Id);
        var (buyer, buyerUser) = AddCompany(CompanyType.Buyer, _metals.Id, name: "B");
        var cat = Catalog(user);
        await cat.CreateProductAsync(Req("rebar", _metals.Id, _unit.Id));

        await Admin().SetOpenAsync(_metals.Id, true);
        Assert.Equal(1, (await cat.GetProductsAsync(new CatalogProductFilter())).TotalCount);

        await Admin().SetOpenAsync(_metals.Id, false);
        Assert.Equal(0, (await cat.GetProductsAsync(new CatalogProductFilter())).TotalCount);
        Assert.Equal(1, (await cat.GetMyProductsAsync()).TotalCount);      // the supplier keeps and manages the product

        var routed = new List<Guid>();
        var rfqs = new RfqService(_db, new FakeCurrentUser { Id = buyerUser.Id }, TestServiceKit.NoOp<INotificationService>(), new FixedClock(),
            new SeqNumbers(), new Router(routed), NullLogger<RfqService>.Instance);
        var rfq = await rfqs.CreateRfqAsync(new CreateRfqRequest(
            "Need rebar", null, null, "Giza", "Giza", "street", new FixedClock().UtcNow.AddDays(5), null, null, null, null, true,
            [new CreateRfqItemRequest(_metals.Id, null, "Rebar", "x", 5, null, null, null, new Dictionary<string, string> { ["form"] = "rebar", ["quantityUnit"] = "ton" })]));
        Assert.True(_db.Rfqs.Single(r => r.Id == rfq.Id).ClosedSectorDemand);
        Assert.Empty(routed);
        _ = buyer;
    }

    private sealed class SeqNumbers : IRfqNumberGenerator
    {
        public Task<string> NextRfqNumberAsync(DateTimeOffset date, CancellationToken cancellationToken = default)
            => Task.FromResult("RFQ-A-" + Guid.NewGuid().ToString("N")[..6]);
    }

    private sealed class Router(List<Guid> routed) : IRfqSupplierRouter
    {
        public Task<IReadOnlyList<Guid>> SelectSuppliersAsync(Guid rfqId, CancellationToken cancellationToken = default)
        {
            routed.Add(rfqId);
            return Task.FromResult<IReadOnlyList<Guid>>([]);
        }
    }

    // ---------------------------------------------------------------- a NEW deal cannot start in a closed sector

    private (Offer offer, User buyerUser) OfferFor(MaterialCategory category)
    {
        var (buyer, buyerUser) = AddCompany(CompanyType.Buyer, category.Id, name: "Buyer");
        var (supplier, _) = AddCompany(CompanyType.Supplier, category.Id, name: "Supplier");
        var rfq = new Rfq
        {
            Id = Guid.NewGuid(), RfqNumber = "RFQ-1", BuyerCompanyId = buyer.Id, Title = "Need", Status = RfqStatus.Published,
            ClosingDateUtc = DateTimeOffset.UtcNow.AddDays(5), DeliveryGovernorate = "Giza", DeliveryCity = "Giza", DeliveryAddress = "x",
        };
        var offer = new Offer
        {
            Id = Guid.NewGuid(), OfferNumber = "OFR-1", RfqId = rfq.Id, SupplierCompanyId = supplier.Id, Status = OfferStatus.Submitted,
            TotalAmount = 1000, ValidityDateUtc = DateTimeOffset.UtcNow.AddDays(5),
        };
        _db.Rfqs.Add(rfq);
        _db.RfqItems.Add(new RfqItem { Id = Guid.NewGuid(), RfqId = rfq.Id, CategoryId = category.Id, MaterialName = "x", Quantity = 1, LineNumber = 1 });
        _db.Offers.Add(offer);
        _db.SaveChanges();
        return (offer, buyerUser);
    }

    private OfferService Offers(User user) => new(_db, new FakeCurrentUser { Id = user.Id }, TestServiceKit.NoOp<INotificationService>(),
        TestServiceKit.NoOp<IEmailService>(), new FixedClock(), NullLogger<OfferService>.Instance);

    [Fact]
    public async Task AcceptingAnOffer_InAClosedSector_IsRefused_AndInAnOpenSectorTheGateDoesNotStopIt()
    {
        var (closedOffer, closedBuyer) = OfferFor(_metals);
        var ex = await Assert.ThrowsAsync<ConflictException>(() => Offers(closedBuyer).AcceptOfferAsync(closedOffer.Id, new AcceptOfferRequest()));
        Assert.Equal(ErrorCodes.SectorClosed, ex.GetCode());
        Assert.Equal(OfferStatus.Submitted, _db.Offers.AsNoTracking().Single(o => o.Id == closedOffer.Id).Status);
        Assert.Empty(_db.Deals);

        var (openOffer, openBuyer) = OfferFor(_textiles);
        var other = await Record.ExceptionAsync(() => Offers(openBuyer).AcceptOfferAsync(openOffer.Id, new AcceptOfferRequest()));
        Assert.True(other is null || other.GetCode() != ErrorCodes.SectorClosed);
    }

    [Fact]
    public async Task AcceptingANegotiation_InAClosedSector_IsRefused_ButAnOpenOneIsNot()
    {
        async Task<(ProductNegotiation neg, User supplierUser)> Negotiation(MaterialCategory category)
        {
            var (buyer, buyerUser) = AddCompany(CompanyType.Buyer, category.Id, name: "B" + category.Code);
            var (supplier, supplierUser) = AddCompany(CompanyType.Supplier, category.Id, name: "S" + category.Code);
            var product = new CatalogProduct
            {
                Id = Guid.NewGuid(), CategoryId = category.Id, UnitId = _unit.Id, SupplierCompanyId = supplier.Id,
                NameAr = "x", NameEn = "x", UnitPrice = 10, IsActive = true, PricingMode = ProductPricingMode.Negotiable,
            };
            var neg = new ProductNegotiation
            {
                Id = Guid.NewGuid(), NegotiationNumber = "N-" + category.Code, CatalogProductId = product.Id, BuyerCompanyId = buyer.Id, BuyerUserId = buyerUser.Id,
                SupplierCompanyId = supplier.Id, CurrentUnitPrice = 10, Quantity = 5, CurrentTotalPrice = 50, Status = ProductNegotiationStatus.PendingSupplierResponse,
                LastActionByCompanyId = buyer.Id, LastActionByUserId = buyerUser.Id,
            };
            _db.AddRange(product, neg);
            await _db.SaveChangesAsync();
            return (neg, supplierUser);
        }

        NegotiationService Svc(User u) => new(_db, new FakeCurrentUser { Id = u.Id }, new FixedClock(), TestServiceKit.NoOp<INotificationService>(), NullLogger<NegotiationService>.Instance);

        var (closedNeg, closedSupplier) = await Negotiation(_metals);
        var ex = await Assert.ThrowsAsync<ConflictException>(() => Svc(closedSupplier).AcceptNegotiationAsync(closedNeg.Id));
        Assert.Equal(ErrorCodes.SectorClosed, ex.GetCode());
        Assert.Empty(_db.Deals);

        var (openNeg, openSupplier) = await Negotiation(_textiles);
        var other = await Record.ExceptionAsync(() => Svc(openSupplier).AcceptNegotiationAsync(openNeg.Id));
        Assert.True(other is null || other.GetCode() != ErrorCodes.SectorClosed);
    }
}
