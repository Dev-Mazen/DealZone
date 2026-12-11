using DealZone.Application.Admin.DTOs;
using DealZone.Application.Common.Exceptions;
using DealZone.Application.Common.Interfaces;
using DealZone.Application.Common.Models;
using DealZone.Domain.Companies;
using DealZone.Application.Common.Localization;
using DealZone.Domain.Exceptions;
using DealZone.Domain.Notifications;
using DealZone.Domain.Rfqs;
using System.Globalization;
using System.Text;
using DealZone.Infrastructure.Options;
using DealZone.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;

namespace DealZone.Infrastructure.Services;

/// <summary>Admin control of the sector gate: list sectors with their demand, open or close one.</summary>
public class SectorAdminService : ISectorAdminService
{
    private readonly DealZoneDbContext _db;
    private readonly ICurrentUser _currentUser;
    private readonly ILogger<SectorAdminService> _logger;
    private readonly RoutingSettings? _routing;
    private readonly INotificationService? _notifications;

    public SectorAdminService(DealZoneDbContext db, ICurrentUser currentUser, ILogger<SectorAdminService> logger,
        IOptions<RoutingSettings>? routing = null, INotificationService? notifications = null)
    {
        _notifications = notifications;
        _db = db;
        _currentUser = currentUser;
        _logger = logger;
        _routing = routing?.Value;
    }

    public async Task<IReadOnlyList<SectorGateRow>> ListAsync(CancellationToken cancellationToken = default, bool includeArchived = false)
    {
        var categories = await _db.MaterialCategories.AsNoTracking()
            .Where(c => includeArchived || !c.IsArchived)
            .Select(c => new { c.Id, c.ParentCategoryId, c.Code, c.NameAr, c.NameEn, c.DisplayOrder, c.IsOpen, c.IsArchived })
            .ToListAsync(cancellationToken);
        var parent = categories.ToDictionary(c => c.Id, c => c.ParentCategoryId);
        Guid RootOf(Guid id)
        {
            var current = id;
            for (var depth = 0; depth < 32 && parent.TryGetValue(current, out var p) && p.HasValue; depth++)
                current = p.Value;
            return current;
        }

        // Narrow projections; at today's volume the aggregation in memory is fine.
        var rfqs = await _db.Rfqs.AsNoTracking()
            .Where(r => !r.IsDeleted && r.Status != RfqStatus.Draft)
            .Select(r => new
            {
                r.BuyerCompanyId,
                Categories = r.Items.Select(i => i.CategoryId).ToList(),
                r.TargetCategoryId,
                Waiting = r.Status == RfqStatus.Published && r.ClosedSectorDemand && r.DemandConfirmedAtUtc == null,
                r.TargetBudget
            })
            .ToListAsync(cancellationToken);
        var products = await _db.CatalogProducts.AsNoTracking()
            .Where(p => p.IsActive && !p.IsArchived)
            .Select(p => new { p.CategoryId, p.SupplierCompanyId })
            .ToListAsync(cancellationToken);

        var rfqSectors = rfqs.Select(r =>
        {
            var ids = r.Categories.ToList();
            if (r.TargetCategoryId.HasValue) ids.Add(r.TargetCategoryId.Value);
            var roots = ids.Where(parent.ContainsKey).Select(RootOf).ToHashSet();
            return (r.BuyerCompanyId, Roots: roots, r.Waiting, r.TargetBudget);
        }).ToList();
        var productRoots = products.Where(p => parent.ContainsKey(p.CategoryId)).Select(p => (Root: RootOf(p.CategoryId), p.SupplierCompanyId)).ToList();
        var lastChanges = (await _db.SectorGateAudits.AsNoTracking().OrderByDescending(a => a.ChangedAtUtc).ToListAsync(cancellationToken))
            .GroupBy(a => a.SectorId).ToDictionary(g => g.Key, g => g.First());

        // Phase 3.5: companies registered per sector. A company that picked a sector (SectorId) counts there; an older row
        // is matched through the configured keywords of its declared industry, like the routing does.
        var companies = await _db.Companies.AsNoTracking()
            .Where(c => c.IsActive)
            .Select(c => new { c.CompanyType, c.IndustrySector, c.SectorId, c.NotifyOnSectorOpen })
            .ToListAsync(cancellationToken);
        var rootRows = categories.Where(c => c.ParentCategoryId == null).ToList();
        var keywordsOf = rootRows.ToDictionary(r => r.Id, r => SectorGate.KeywordsOf(_routing, r.Code));
        var openRoots = rootRows.Where(r => r.IsOpen).Select(r => r.Id).ToHashSet();
        var companySectors = companies.Select(c =>
        {
            HashSet<Guid> roots;
            if (c.SectorId.HasValue && parent.ContainsKey(c.SectorId.Value))
                roots = [RootOf(c.SectorId.Value)];
            else
            {
                var text = (c.IndustrySector ?? string.Empty).ToLowerInvariant();
                roots = rootRows.Where(r => keywordsOf[r.Id].Any(text.Contains)).Select(r => r.Id).ToHashSet();
                // "Textiles & Food" is in an open sector, so it is not waiting for the closed one.
                if (roots.Overlaps(openRoots)) roots.ExceptWith(rootRows.Where(r => !r.IsOpen).Select(r => r.Id));
            }
            return (c.CompanyType, c.NotifyOnSectorOpen, Roots: roots);
        }).ToList();

        return categories
            .Where(c => c.ParentCategoryId == null)
            .OrderBy(c => c.DisplayOrder).ThenBy(c => c.NameEn)
            .Select(c =>
            {
                var mine = rfqSectors.Where(r => r.Roots.Contains(c.Id)).ToList();
                var inSector = companySectors.Where(x => x.Roots.Contains(c.Id)).ToList();
                var buyers = inSector.Where(x => x.CompanyType == CompanyType.Buyer).ToList();
                var suppliers = inSector.Where(x => x.CompanyType == CompanyType.Supplier).ToList();
                var waiting = new SectorWaitingCounts(
                    buyers.Count, buyers.Count(x => x.NotifyOnSectorOpen),
                    suppliers.Count, suppliers.Count(x => x.NotifyOnSectorOpen));
                return new SectorGateRow(
                    c.Id, c.Code, c.NameAr, c.NameEn, c.DisplayOrder, c.IsOpen,
                    mine.Count,
                    mine.Select(r => r.BuyerCompanyId).Distinct().Count(),
                    productRoots.Count(r => r.Root == c.Id),
                    waiting,
                    DemandOf(mine.Where(r => r.Waiting).Select(r => (r.BuyerCompanyId, r.TargetBudget)).ToList(), productRoots.Where(r => r.Root == c.Id).ToList()),
                    lastChanges.TryGetValue(c.Id, out var last) ? new SectorLastChange(last.IsOpen, last.ChangedByEmail, last.ChangedAtUtc) : null,
                    c.IsArchived);
            })
            .ToList();
    }

    private static SectorWaitingDemand DemandOf(List<(Guid BuyerCompanyId, decimal? Budget)> waitingRfqs, List<(Guid Root, Guid SupplierCompanyId)> products)
    {
        var withBudget = waitingRfqs.Where(r => r.Budget is > 0).ToList();
        return new SectorWaitingDemand(
            waitingRfqs.Count,
            waitingRfqs.Select(r => r.BuyerCompanyId).Distinct().Count(),
            withBudget.Sum(r => r.Budget!.Value),
            waitingRfqs.Count - withBudget.Count,
            products.Count,
            products.Select(p => p.SupplierCompanyId).Distinct().Count());
    }

    public async Task<PagedResult<ClosedSectorDemandRow>> ListDemandAsync(ClosedSectorDemandFilter filter, CancellationToken cancellationToken = default)
    {
        var page = Math.Max(1, filter.PageNumber);
        var size = Math.Clamp(filter.PageSize, 1, 100);

        var query = _db.Rfqs.AsNoTracking().Where(r => !r.IsDeleted && r.ClosedSectorDemand);
        if (filter.FromUtc.HasValue) query = query.Where(r => r.CreatedAtUtc >= filter.FromUtc.Value);
        if (filter.ToUtc.HasValue) query = query.Where(r => r.CreatedAtUtc <= filter.ToUtc.Value);

        // Narrow projection (no contact columns); the sector is the root of the category tree, so it is resolved in memory.
        var rows = await query
            .OrderByDescending(r => r.CreatedAtUtc)
            .Select(r => new
            {
                r.Id, r.RfqNumber, r.DeliveryGovernorate, r.CreatedAtUtc, r.TargetCategoryId,
                BuyerTradeName = r.BuyerCompany!.TradeName,
                Items = r.Items.OrderBy(i => i.LineNumber).Select(i => new
                {
                    i.CategoryId, i.MaterialName, i.Quantity,
                    UnitCode = i.UnitOfMeasure != null ? i.UnitOfMeasure.Code : null,
                    UnitNameAr = i.UnitOfMeasure != null ? i.UnitOfMeasure.NameAr : null,
                    UnitNameEn = i.UnitOfMeasure != null ? i.UnitOfMeasure.NameEn : null,
                    i.SpecValuesJson,
                }).ToList(),
            })
            .ToListAsync(cancellationToken);

        var categories = await _db.MaterialCategories.AsNoTracking()
            .Select(c => new { c.Id, c.ParentCategoryId, c.Code, c.NameAr, c.NameEn })
            .ToListAsync(cancellationToken);
        var byId = categories.ToDictionary(c => c.Id);
        var rootOf = (Guid id) =>
        {
            var current = byId[id];
            for (var depth = 0; depth < 32 && current.ParentCategoryId.HasValue && byId.TryGetValue(current.ParentCategoryId.Value, out var p); depth++)
                current = p;
            return current;
        };

        var list = rows
            .Select(r =>
            {
                var first = r.Items.FirstOrDefault();
                var specUnit = SpecTemplates.UnitFromSpecValues(first?.SpecValuesJson);
                var categoryId = first?.CategoryId ?? r.TargetCategoryId;
                if (categoryId is null || !byId.ContainsKey(categoryId.Value)) return null;
                var sector = rootOf(categoryId.Value);
                return new ClosedSectorDemandRow(
                    r.Id, r.RfqNumber, sector.Id, sector.Code, sector.NameAr, sector.NameEn,
                    first?.MaterialName ?? string.Empty, first?.Quantity ?? 0,
                    first?.UnitCode ?? specUnit?.Code ?? string.Empty,
                    first?.UnitNameAr ?? specUnit?.NameAr ?? string.Empty, first?.UnitNameEn ?? specUnit?.NameEn ?? string.Empty,
                    r.Items.Count, r.DeliveryGovernorate, r.BuyerTradeName, r.CreatedAtUtc);
            })
            .Where(x => x != null && (!filter.SectorId.HasValue || x.SectorId == filter.SectorId.Value))
            .Select(x => x!)
            .ToList();

        var paged = list.Skip((page - 1) * size).Take(size).ToList();
        return PagedResult<ClosedSectorDemandRow>.Create(paged, page, size, list.Count);
    }

    public async Task<SectorGateRow> SetOpenAsync(Guid sectorId, bool isOpen, CancellationToken cancellationToken = default)
    {
        var sector = await RequireSectorAsync(sectorId, cancellationToken, tracked: true);

        if (sector.IsOpen != isOpen)
        {
            var now = DateTimeOffset.UtcNow;
            sector.IsOpen = isOpen;
            var audit = new SectorGateAudit
            {
                SectorId = sector.Id, IsOpen = isOpen, ChangedAtUtc = now,
                ChangedByUserId = _currentUser.Id, ChangedByEmail = _currentUser.Email,
            };
            _db.SectorGateAudits.Add(audit);
            await _db.SaveChangesAsync(cancellationToken);
            _logger.LogInformation("Sector {SectorCode} {State} by admin {AdminId}", sector.Code, isOpen ? "opened" : "closed", _currentUser.Id);

            if (isOpen) await ReleaseWaitingAsync(sector, audit, now, cancellationToken);
            else await ResetInvitationsAsync(sector.Id, cancellationToken);
        }

        return (await ListAsync(cancellationToken)).First(r => r.Id == sectorId);
    }

    private async Task<DealZone.Domain.Catalog.MaterialCategory> RequireSectorAsync(Guid sectorId, CancellationToken ct, bool tracked = false)
    {
        var query = tracked ? _db.MaterialCategories : _db.MaterialCategories.AsNoTracking();
        var sector = await query.FirstOrDefaultAsync(c => c.Id == sectorId && !c.IsArchived, ct)
            ?? throw new NotFoundException($"Sector {sectorId} was not found.");
        if (sector.ParentCategoryId != null)
            throw new ValidationException(nameof(sectorId), "Only a top-level category is a sector.");
        return sector;
    }

    /// <summary>Root (sector) id of each category, for the small category tree.</summary>
    private async Task<Func<Guid, Guid?>> RootResolverAsync(CancellationToken ct)
    {
        var parent = await _db.MaterialCategories.AsNoTracking().Select(c => new { c.Id, c.ParentCategoryId }).ToDictionaryAsync(c => c.Id, c => c.ParentCategoryId, ct);
        return id =>
        {
            if (!parent.ContainsKey(id)) return null;
            var current = id;
            for (var depth = 0; depth < 32 && parent.TryGetValue(current, out var p) && p.HasValue; depth++) current = p.Value;
            return current;
        };
    }

    /// <summary>Active companies that picked this sector and agreed to be told when it opens (Law 151/2020). Nobody else.</summary>
    private async Task<List<Company>> ConsentingCompaniesAsync(Guid sectorId, CancellationToken ct)
    {
        var rootOf = await RootResolverAsync(ct);
        var candidates = await _db.Companies.AsNoTracking()
            .Include(c => c.PrimaryContactUser)
            .Where(c => c.IsActive && !c.IsDeleted && c.NotifyOnSectorOpen && c.NotifyConsentAtUtc != null && c.SectorId != null)
            .ToListAsync(ct);
        return candidates.Where(c => rootOf(c.SectorId!.Value) == sectorId).ToList();
    }

    private async Task<List<Rfq>> WaitingRfqsAsync(Guid sectorId, bool tracked, CancellationToken ct)
    {
        var rootOf = await RootResolverAsync(ct);
        var query = tracked ? _db.Rfqs.Include(r => r.Items) : _db.Rfqs.AsNoTracking().Include(r => r.Items);
        var rfqs = await query
            .Where(r => !r.IsDeleted && r.Status == RfqStatus.Published && r.ClosedSectorDemand && r.DemandConfirmedAtUtc == null)
            .ToListAsync(ct);
        return rfqs.Where(r =>
        {
            var ids = r.Items.Select(i => i.CategoryId).ToList();
            if (r.TargetCategoryId.HasValue) ids.Add(r.TargetCategoryId.Value);
            return ids.Any(id => rootOf(id) == sectorId);
        }).ToList();
    }

    private async Task<int> WaitingProductCountAsync(Guid sectorId, CancellationToken ct)
    {
        var rootOf = await RootResolverAsync(ct);
        var categories = await _db.CatalogProducts.AsNoTracking().Where(p => p.IsActive && !p.IsArchived).Select(p => p.CategoryId).ToListAsync(ct);
        return categories.Count(id => rootOf(id) == sectorId);
    }

    public async Task<SectorOpenPreview> PreviewOpenAsync(Guid sectorId, CancellationToken cancellationToken = default)
    {
        await RequireSectorAsync(sectorId, cancellationToken);
        var consenting = await ConsentingCompaniesAsync(sectorId, cancellationToken);
        var told = await _db.SectorOpenNotices.AsNoTracking().Where(n => n.SectorId == sectorId).Select(n => n.CompanyId).ToListAsync(cancellationToken);
        var toNotify = consenting.Where(c => !told.Contains(c.Id)).ToList();
        var rfqs = await WaitingRfqsAsync(sectorId, false, cancellationToken);
        return new SectorOpenPreview(
            toNotify.Count,
            toNotify.Count(c => c.CompanyType == CompanyType.Buyer),
            toNotify.Count(c => c.CompanyType == CompanyType.Supplier),
            rfqs.Count,
            await WaitingProductCountAsync(sectorId, cancellationToken));
    }

    /// <summary>
    /// Opening a sector: waiting demand is invited to confirm (it is NOT routed until the buyer says yes), waiting products
    /// become visible by themselves (the gate is the sector flag), and consenting companies are told once.
    /// Everything is idempotent: closing and reopening never notifies the same company or RFQ twice.
    /// </summary>
    private async Task ReleaseWaitingAsync(DealZone.Domain.Catalog.MaterialCategory sector, SectorGateAudit audit, DateTimeOffset now, CancellationToken ct)
    {
        audit.ProductsReleased = await WaitingProductCountAsync(sector.Id, ct);

        var rfqs = await WaitingRfqsAsync(sector.Id, true, ct);
        foreach (var rfq in rfqs) rfq.DemandSectorOpenedAtUtc ??= now;
        audit.RfqsInvited = rfqs.Count;
        await _db.SaveChangesAsync(ct);

        var companies = await ConsentingCompaniesAsync(sector.Id, ct);
        var told = (await _db.SectorOpenNotices.AsNoTracking().Where(n => n.SectorId == sector.Id).Select(n => n.CompanyId).ToListAsync(ct)).ToHashSet();
        var args = new Dictionary<string, string> { ["sector.ar"] = sector.NameAr, ["sector.en"] = sector.NameEn };
        var notified = 0;

        foreach (var company in companies)
        {
            var mine = rfqs.Where(r => r.BuyerCompanyId == company.Id).ToList();
            if (_notifications is not null)
            {
                foreach (var rfq in mine)
                {
                    await SafeNotifyAsync(company.Id, new LocalizedText("notif.sectorOpened.rfq", new Dictionary<string, string>(args) { ["number"] = rfq.RfqNumber }),
                        "Rfq", rfq.Id, $"sector-open-rfq:{rfq.Id}", ct);
                }
                var unverified = company.VerificationStatus != CompanyVerificationStatus.Approved;
                if (unverified && !told.Contains(company.Id))
                {
                    // The sector opened but this company cannot trade yet: tell it to finish verification (link: /onboarding/verification).
                    var key = company.CompanyType == CompanyType.Supplier ? "notif.sectorOpened.supplier.unverified" : "notif.sectorOpened.buyer.unverified";
                    await SafeNotifyAsync(company.Id, new LocalizedText(key, args), "SectorVerification", sector.Id, $"sector-open:{sector.Id}", ct);
                }
                else if (!unverified && mine.Count == 0 && !told.Contains(company.Id))
                {
                    var key = company.CompanyType == CompanyType.Supplier ? "notif.sectorOpened.supplier" : "notif.sectorOpened.buyer";
                    await SafeNotifyAsync(company.Id, new LocalizedText(key, args), "Sector", sector.Id, $"sector-open:{sector.Id}", ct);
                }
            }

            if (told.Add(company.Id))
            {
                _db.SectorOpenNotices.Add(new SectorOpenNotice { SectorId = sector.Id, CompanyId = company.Id, NotifiedAtUtc = now });
                notified++;
            }
        }

        audit.CompaniesNotified = notified;
        await _db.SaveChangesAsync(ct);
        _logger.LogInformation("Sector {SectorCode} opened: {Companies} companies notified, {Rfqs} RFQs invited, {Products} products released",
            sector.Code, notified, rfqs.Count, audit.ProductsReleased);
    }

    private async Task SafeNotifyAsync(Guid companyId, LocalizedText text, string entityType, Guid entityId, string key, CancellationToken ct)
    {
        try
        {
            await _notifications!.CreateLocalizedNotificationsForCompanyMembersAsync(
                companyId, [CompanyRole.Owner, CompanyRole.Admin], NotificationType.SectorOpened, text, entityType, entityId, key, ct);
        }
        catch (Exception ex) when (ex is not OperationCanceledException)
        {
            _logger.LogWarning(ex, "Could not notify company {CompanyId} that its sector opened.", companyId);
        }
    }

    /// <summary>When a sector closes again, demand that was invited to confirm goes back to plain waiting.</summary>
    private async Task ResetInvitationsAsync(Guid sectorId, CancellationToken ct)
    {
        var rfqs = await WaitingRfqsAsync(sectorId, true, ct);
        foreach (var rfq in rfqs) rfq.DemandSectorOpenedAtUtc = null;
        if (rfqs.Count > 0) await _db.SaveChangesAsync(ct);
    }

    public async Task<byte[]> ExportConsentingCompaniesCsvAsync(Guid sectorId, CancellationToken cancellationToken = default)
    {
        await RequireSectorAsync(sectorId, cancellationToken);
        var companies = await ConsentingCompaniesAsync(sectorId, cancellationToken);
        var sb = new StringBuilder();
        sb.AppendLine("Type,Company,Governorate,City,Contact name,Email,Phone,Consent at (UTC)");
        foreach (var c in companies.OrderBy(c => c.CompanyType).ThenBy(c => c.TradeName))
        {
            var user = c.PrimaryContactUser;
            sb.AppendLine(string.Join(',',
                Csv(c.CompanyType.ToString()), Csv(c.TradeName), Csv(c.Governorate), Csv(c.City),
                Csv(user?.FullName), Csv(user?.Email), Csv(user?.PhoneNumber),
                Csv(c.NotifyConsentAtUtc?.UtcDateTime.ToString("yyyy-MM-dd HH:mm", CultureInfo.InvariantCulture))));
        }
        return new UTF8Encoding(true).GetPreamble().Concat(Encoding.UTF8.GetBytes(sb.ToString())).ToArray();
    }

    /// <summary>One CSV cell: quoted, and a leading = + - @ is neutralised so a spreadsheet never runs it as a formula.</summary>
    private static string Csv(string? value)
    {
        var v = (value ?? string.Empty).Replace("\r", " ").Replace("\n", " ");
        if (v.Length > 0 && "=+-@\t".Contains(v[0])) v = "'" + v;
        return "\"" + v.Replace("\"", "\"\"") + "\"";
    }
}
