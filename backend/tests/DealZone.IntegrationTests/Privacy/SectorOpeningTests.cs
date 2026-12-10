using DealZone.Application.Catalog.DTOs;
using DealZone.Domain.Exceptions;
using DealZone.Application.Common.Interfaces;
using DealZone.Application.Rfqs.DTOs;
using DealZone.Domain.Catalog;
using DealZone.Domain.Companies;
using DealZone.Domain.Identity;
using DealZone.Domain.Notifications;
using DealZone.Domain.Rfqs;
using DealZone.Infrastructure.Options;
using DealZone.Infrastructure.Persistence;
using DealZone.Infrastructure.Persistence.Extensions;
using DealZone.Infrastructure.Services;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging.Abstractions;
using Microsoft.Extensions.Options;

namespace DealZone.IntegrationTests.Privacy;

/// <summary>
/// Round two, section A: closed-sector products stay hidden, waiting demand is not routed until the buyer confirms,
/// opening a sector notifies only consenting companies (once), and the CSV never lists the others.
/// </summary>
public class SectorOpeningTests
{
    private readonly DealZoneDbContext _db = TestServiceKit.NewContext();
    private readonly MaterialCategory _metals = Cat("METALS", false);
    private readonly MaterialCategory _rebar;
    private readonly UnitOfMeasure _unit = new() { Id = Guid.NewGuid(), Code = "ton", NameAr = "طن", NameEn = "Ton" };
    private readonly FakeCurrentUser _admin = new() { Id = Guid.NewGuid(), Email = "admin@test.local", IsSystemAdmin = true };

    private static MaterialCategory Cat(string code, bool open, MaterialCategory? parent = null) =>
        new() { Id = Guid.NewGuid(), Code = code, NameAr = "معادن", NameEn = "Metals", IsOpen = open, ParentCategoryId = parent?.Id };

    public SectorOpeningTests()
    {
        _rebar = Cat("REBAR", false, _metals);
        _db.AddRange(_metals, _rebar, _unit);
        _db.SaveChanges();
    }

    private (Company company, User user) AddCompany(CompanyType type, bool consent, string name = "Co")
    {
        var user = new User { Id = Guid.NewGuid(), Email = $"{Guid.NewGuid():N}@test.local", FullName = name + " Owner", PhoneNumber = "01012345678", PreferredLanguage = "en" };
        var company = new Company
        {
            Id = Guid.NewGuid(), LegalName = name, TradeName = name, CompanyType = type, IndustrySector = "Metals",
            VerificationStatus = CompanyVerificationStatus.Approved, Governorate = "Cairo", City = "Cairo",
            PrimaryContactUserId = user.Id, SectorId = _metals.Id,
            NotifyOnSectorOpen = consent, NotifyConsentAtUtc = consent ? DateTimeOffset.UtcNow : null,
        };
        _db.Users.Add(user);
        _db.Companies.Add(company);
        _db.CompanyMembers.Add(new CompanyMember { Id = Guid.NewGuid(), CompanyId = company.Id, UserId = user.Id, Role = CompanyRole.Owner, IsActive = true });
        _db.SaveChanges();
        return (company, user);
    }

    private Rfq WaitingRfq(Company buyer, decimal? budget = null)
    {
        var rfq = new Rfq
        {
            Id = Guid.NewGuid(), RfqNumber = "RFQ-W-" + Guid.NewGuid().ToString("N")[..6], BuyerCompanyId = buyer.Id, Title = "Rebar",
            Status = RfqStatus.Published, ClosedSectorDemand = true, ClosingDateUtc = DateTimeOffset.UtcNow.AddDays(-1),
            DeliveryGovernorate = "Giza", DeliveryCity = "Giza", DeliveryAddress = "", TargetBudget = budget, TargetCategoryId = _rebar.Id,
        };
        _db.Rfqs.Add(rfq);
        _db.RfqItems.Add(new RfqItem { Id = Guid.NewGuid(), RfqId = rfq.Id, CategoryId = _rebar.Id, MaterialName = "Rebar", Quantity = 5, LineNumber = 1 });
        _db.SaveChanges();
        return rfq;
    }

    private CatalogProduct Product(Company supplier)
    {
        var p = new CatalogProduct
        {
            Id = Guid.NewGuid(), CategoryId = _metals.Id, UnitId = _unit.Id, SupplierCompanyId = supplier.Id,
            NameAr = "حديد", NameEn = "Rebar", UnitPrice = 10, IsActive = true,
        };
        _db.CatalogProducts.Add(p);
        _db.SaveChanges();
        return p;
    }

    private NotificationService Notifier() =>
        new(_db, _admin, new FixedClock(), NullLogger<NotificationService>.Instance, TestServiceKit.NoOp<IEmailOutboxEnqueuer>());

    private SectorAdminService Admin() =>
        new(_db, _admin, NullLogger<SectorAdminService>.Instance, null, Notifier());

    private RfqService Rfqs(User buyer) => new(
        _db, new FakeCurrentUser { Id = buyer.Id }, TestServiceKit.NoOp<INotificationService>(), new FixedClock(),
        TestServiceKit.NoOp<IRfqNumberGenerator>(), new RecordingRouter(_db), NullLogger<RfqService>.Instance);

    private sealed class RecordingRouter(DealZoneDbContext db) : IRfqSupplierRouter
    {
        public static readonly List<Guid> Routed = [];
        public Task<IReadOnlyList<Guid>> SelectSuppliersAsync(Guid rfqId, CancellationToken cancellationToken = default)
        {
            Routed.Add(rfqId);
            return Task.FromResult<IReadOnlyList<Guid>>([]);
        }
    }

    // ---- products ----

    [Fact]
    public async Task ClosedSectorProduct_IsHiddenFromList_AndNotReachableById_UntilTheSectorOpens()
    {
        var (supplier, user) = AddCompany(CompanyType.Supplier, true);
        var product = Product(supplier);
        var catalog = new CatalogService(_db, new FakeCurrentUser { Id = user.Id }, new Microsoft.Extensions.Configuration.ConfigurationBuilder().Build(), NullLogger<CatalogService>.Instance);

        Assert.Equal(0, (await catalog.GetProductsAsync(new CatalogProductFilter())).TotalCount);
        await Assert.ThrowsAsync<NotFoundException>(() => catalog.GetProductByIdAsync(product.Id));
        // the supplier still sees (and manages) their own product
        Assert.Equal(1, (await catalog.GetMyProductsAsync()).TotalCount);

        await Admin().SetOpenAsync(_metals.Id, true);

        Assert.Equal(1, (await catalog.GetProductsAsync(new CatalogProductFilter())).TotalCount);
        Assert.Equal(product.Id, (await catalog.GetProductByIdAsync(product.Id)).Id);
    }

    // ---- waiting demand ----

    [Fact]
    public void WaitingDemand_HasItsOwnDisplayStatus_UntilConfirmed()
    {
        var (buyer, _) = AddCompany(CompanyType.Buyer, true);
        var rfq = WaitingRfq(buyer);
        Assert.Equal(RfqDisplayStatus.WaitingForSector, RfqDisplayStatus.Of(rfq));

        rfq.DemandSectorOpenedAtUtc = DateTimeOffset.UtcNow;
        Assert.Equal(RfqDisplayStatus.WaitingForConfirmation, RfqDisplayStatus.Of(rfq));

        rfq.DemandConfirmedAtUtc = DateTimeOffset.UtcNow;
        Assert.Equal("Published", RfqDisplayStatus.Of(rfq));
    }

    [Fact]
    public async Task WaitingDemand_IsNotVisibleToSuppliers_BeforeConfirmation()
    {
        var (buyer, _) = AddCompany(CompanyType.Buyer, true);
        var waiting = WaitingRfq(buyer);
        waiting.ClosingDateUtc = DateTimeOffset.UtcNow.AddDays(3);
        await _db.SaveChangesAsync();

        Assert.Empty(await _db.Rfqs.NotWaitingForSector().Where(r => r.Id == waiting.Id).ToListAsync());
        waiting.DemandConfirmedAtUtc = DateTimeOffset.UtcNow;
        await _db.SaveChangesAsync();
        Assert.Single(await _db.Rfqs.NotWaitingForSector().Where(r => r.Id == waiting.Id).ToListAsync());
    }

    [Fact]
    public async Task OpeningTheSector_DoesNotRoute_UntilTheBuyerConfirms_ThenRoutesOnce()
    {
        var (buyer, buyerUser) = AddCompany(CompanyType.Buyer, true);
        var rfq = WaitingRfq(buyer);
        RecordingRouter.Routed.Clear();
        var svc = Rfqs(buyerUser);

        // still closed: confirming is refused
        var closed = await Assert.ThrowsAsync<ConflictException>(() => svc.ConfirmWaitingDemandAsync(rfq.Id, null));
        Assert.Equal("rfq.sector.stillClosed", closed.GetCode());

        await Admin().SetOpenAsync(_metals.Id, true);
        var invited = await _db.Rfqs.AsNoTracking().SingleAsync(r => r.Id == rfq.Id);
        Assert.NotNull(invited.DemandSectorOpenedAtUtc);
        Assert.Null(invited.DemandConfirmedAtUtc);
        Assert.DoesNotContain(rfq.Id, RecordingRouter.Routed);       // no routing before the buyer says yes

        var detail = await svc.ConfirmWaitingDemandAsync(rfq.Id, null);
        Assert.Equal("Published", detail.DisplayStatus);
        Assert.Contains(rfq.Id, RecordingRouter.Routed);
        var confirmed = await _db.Rfqs.AsNoTracking().SingleAsync(r => r.Id == rfq.Id);
        Assert.True(confirmed.ClosingDateUtc > new FixedClock().UtcNow);  // a new deadline: the old one had passed

        // a second click changes nothing and routes nothing more
        RecordingRouter.Routed.Clear();
        await svc.ConfirmWaitingDemandAsync(rfq.Id, null);
        Assert.Empty(RecordingRouter.Routed);
    }

    [Fact]
    public async Task OnlyTheOwner_CanConfirmTheirWaitingDemand()
    {
        var (buyer, _) = AddCompany(CompanyType.Buyer, true);
        var (_, other) = AddCompany(CompanyType.Buyer, true, "Other");
        var rfq = WaitingRfq(buyer);
        await Admin().SetOpenAsync(_metals.Id, true);

        await Assert.ThrowsAsync<ForbiddenException>(() => Rfqs(other).ConfirmWaitingDemandAsync(rfq.Id, null));
    }

    [Fact]
    public async Task ClosingTheSectorAgain_ResetsTheInvitation()
    {
        var (buyer, _) = AddCompany(CompanyType.Buyer, true);
        var rfq = WaitingRfq(buyer);
        await Admin().SetOpenAsync(_metals.Id, true);
        await Admin().SetOpenAsync(_metals.Id, false);

        var row = await _db.Rfqs.AsNoTracking().SingleAsync(r => r.Id == rfq.Id);
        Assert.Null(row.DemandSectorOpenedAtUtc);
        Assert.Equal(RfqDisplayStatus.WaitingForSector, RfqDisplayStatus.Of(row));
    }

    // ---- notifications ----

    [Fact]
    public async Task Opening_NotifiesConsentingCompaniesOnly()
    {
        var (yes, yesUser) = AddCompany(CompanyType.Supplier, true, "Yes");
        var (no, noUser) = AddCompany(CompanyType.Supplier, false, "No");
        var (buyer, buyerUser) = AddCompany(CompanyType.Buyer, true, "Buyer");

        await Admin().SetOpenAsync(_metals.Id, true);

        var notified = await _db.Notifications.AsNoTracking().Where(n => n.Type == NotificationType.SectorOpened).Select(n => n.UserId).ToListAsync();
        Assert.Contains(yesUser.Id, notified);
        Assert.Contains(buyerUser.Id, notified);
        Assert.DoesNotContain(noUser.Id, notified);
        Assert.False(await _db.SectorOpenNotices.AnyAsync(n => n.CompanyId == no.Id));
        Assert.True(await _db.SectorOpenNotices.AnyAsync(n => n.CompanyId == yes.Id));
    }

    [Fact]
    public async Task Notification_IsTemplated_SoEachUserReadsItInTheirLanguage()
    {
        var (_, user) = AddCompany(CompanyType.Supplier, true);
        await Admin().SetOpenAsync(_metals.Id, true);

        var n = await _db.Notifications.AsNoTracking().SingleAsync(x => x.UserId == user.Id);
        Assert.Equal("notif.sectorOpened.supplier", n.TemplateKey);
        var ar = DealZone.Application.Common.Localization.BackendText.Get(n.TemplateKey + ".title", "ar", new Dictionary<string, string> { ["sector.ar"] = "معادن", ["sector.en"] = "Metals" });
        var en = DealZone.Application.Common.Localization.BackendText.Get(n.TemplateKey + ".title", "en", new Dictionary<string, string> { ["sector.ar"] = "معادن", ["sector.en"] = "Metals" });
        Assert.Contains("معادن", ar);
        Assert.Contains("Metals", en);
        Assert.True(EmailEventPolicy.ShouldEmail(NotificationType.SectorOpened));
    }

    [Fact]
    public async Task CloseAndReopen_NeverNotifiesTwice()
    {
        var (_, supplierUser) = AddCompany(CompanyType.Supplier, true);
        var (buyer, buyerUser) = AddCompany(CompanyType.Buyer, true);
        WaitingRfq(buyer);

        for (var i = 0; i < 3; i++)
        {
            await Admin().SetOpenAsync(_metals.Id, true);
            await Admin().SetOpenAsync(_metals.Id, false);
        }

        var all = await _db.Notifications.AsNoTracking().Where(n => n.Type == NotificationType.SectorOpened).ToListAsync();
        Assert.Single(all, n => n.UserId == supplierUser.Id);
        Assert.Single(all, n => n.UserId == buyerUser.Id);     // the buyer with a waiting RFQ gets the RFQ message once
        Assert.Equal(2, await _db.SectorOpenNotices.CountAsync());
        Assert.Equal(6, await _db.SectorGateAudits.CountAsync());
    }

    [Fact]
    public async Task Audit_RecordsWhoOpenedAndWhen()
    {
        await Admin().SetOpenAsync(_metals.Id, true);

        var row = (await Admin().ListAsync()).Single(r => r.Id == _metals.Id);
        Assert.NotNull(row.LastChange);
        Assert.True(row.LastChange!.IsOpen);
        Assert.Equal("admin@test.local", row.LastChange.ByEmail);
    }

    // ---- admin numbers, preview, CSV ----

    [Fact]
    public async Task Admin_SeesWaitingDemand_Products_AndThePreviewCount()
    {
        var (buyer, _) = AddCompany(CompanyType.Buyer, true);
        var (buyer2, _) = AddCompany(CompanyType.Buyer, false);
        var (supplier, _) = AddCompany(CompanyType.Supplier, true);
        AddCompany(CompanyType.Supplier, false);
        WaitingRfq(buyer, 1000);
        WaitingRfq(buyer, 500);
        WaitingRfq(buyer2);
        Product(supplier);

        var row = (await Admin().ListAsync()).Single(r => r.Id == _metals.Id);
        Assert.NotNull(row.Demand);
        Assert.Equal(3, row.Demand!.WaitingRfqs);
        Assert.Equal(2, row.Demand.WaitingRfqBuyers);
        Assert.Equal(1500m, row.Demand.RoughValue);
        Assert.Equal(1, row.Demand.RfqsWithoutBudget);
        Assert.Equal(1, row.Demand.WaitingProducts);
        Assert.Equal(1, row.Demand.WaitingProductSuppliers);

        var preview = await Admin().PreviewOpenAsync(_metals.Id);
        Assert.Equal(2, preview.CompaniesToNotify);   // the consenting buyer and the consenting supplier
        Assert.Equal(1, preview.BuyersToNotify);
        Assert.Equal(1, preview.SuppliersToNotify);
        Assert.Equal(3, preview.WaitingRfqs);
        Assert.Equal(1, preview.WaitingProducts);

        await Admin().SetOpenAsync(_metals.Id, true);
        Assert.Equal(0, (await Admin().PreviewOpenAsync(_metals.Id)).CompaniesToNotify);   // already told
    }

    [Fact]
    public async Task Csv_HasOnlyConsentingCompanies_AndNeutralisesFormulas()
    {
        AddCompany(CompanyType.Supplier, true, "=Yes Steel");
        AddCompany(CompanyType.Buyer, true, "Also Yes");
        AddCompany(CompanyType.Supplier, false, "Never Listed");
        AddCompany(CompanyType.Buyer, false, "Nor This");

        var bytes = await Admin().ExportConsentingCompaniesCsvAsync(_metals.Id);
        var text = System.Text.Encoding.UTF8.GetString(bytes);

        Assert.Equal([0xEF, 0xBB, 0xBF], bytes.Take(3).Select(b => (int)b).ToArray());
        Assert.Contains("Also Yes", text);
        Assert.Contains("'=Yes Steel", text);                 // never a live formula
        Assert.DoesNotContain("Never Listed", text);
        Assert.DoesNotContain("Nor This", text);
        Assert.Equal(3, text.TrimEnd().Split('\n').Length);   // header + 2 consenting rows
    }
}
