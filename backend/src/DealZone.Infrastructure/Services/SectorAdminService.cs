using DealZone.Application.Admin.DTOs;
using DealZone.Application.Common.Exceptions;
using DealZone.Application.Common.Interfaces;
using DealZone.Application.Common.Models;
using DealZone.Domain.Companies;
using DealZone.Domain.Exceptions;
using DealZone.Domain.Rfqs;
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

    public SectorAdminService(DealZoneDbContext db, ICurrentUser currentUser, ILogger<SectorAdminService> logger, IOptions<RoutingSettings>? routing = null)
    {
        _db = db;
        _currentUser = currentUser;
        _logger = logger;
        _routing = routing?.Value;
    }

    public async Task<IReadOnlyList<SectorGateRow>> ListAsync(CancellationToken cancellationToken = default)
    {
        var categories = await _db.MaterialCategories.AsNoTracking()
            .Where(c => !c.IsArchived)
            .Select(c => new { c.Id, c.ParentCategoryId, c.Code, c.NameAr, c.NameEn, c.DisplayOrder, c.IsOpen })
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
                r.TargetCategoryId
            })
            .ToListAsync(cancellationToken);
        var products = await _db.CatalogProducts.AsNoTracking()
            .Where(p => p.IsActive && !p.IsArchived)
            .Select(p => p.CategoryId)
            .ToListAsync(cancellationToken);

        var rfqSectors = rfqs.Select(r =>
        {
            var ids = r.Categories.ToList();
            if (r.TargetCategoryId.HasValue) ids.Add(r.TargetCategoryId.Value);
            var roots = ids.Where(parent.ContainsKey).Select(RootOf).ToHashSet();
            return (r.BuyerCompanyId, Roots: roots);
        }).ToList();
        var productRoots = products.Where(parent.ContainsKey).Select(RootOf).ToList();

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
                    productRoots.Count(r => r == c.Id),
                    waiting);
            })
            .ToList();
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
        var sector = await _db.MaterialCategories.FirstOrDefaultAsync(c => c.Id == sectorId && !c.IsArchived, cancellationToken)
            ?? throw new NotFoundException($"Sector {sectorId} was not found.");
        if (sector.ParentCategoryId != null)
        {
            throw new ValidationException(nameof(sectorId), "Only a top-level category is a sector.");
        }

        if (sector.IsOpen != isOpen)
        {
            sector.IsOpen = isOpen;
            await _db.SaveChangesAsync(cancellationToken);
            _logger.LogInformation("Sector {SectorCode} {State} by admin {AdminId}", sector.Code, isOpen ? "opened" : "closed", _currentUser.Id);
        }

        return (await ListAsync(cancellationToken)).First(r => r.Id == sectorId);
    }
}
