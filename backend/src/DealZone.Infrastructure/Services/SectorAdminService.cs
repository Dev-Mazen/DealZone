using DealZone.Application.Admin.DTOs;
using DealZone.Application.Common.Exceptions;
using DealZone.Application.Common.Interfaces;
using DealZone.Application.Common.Models;
using DealZone.Domain.Exceptions;
using DealZone.Domain.Rfqs;
using DealZone.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging;

namespace DealZone.Infrastructure.Services;

/// <summary>Admin control of the sector gate: list sectors with their demand, open or close one.</summary>
public class SectorAdminService : ISectorAdminService
{
    private readonly DealZoneDbContext _db;
    private readonly ICurrentUser _currentUser;
    private readonly ILogger<SectorAdminService> _logger;

    public SectorAdminService(DealZoneDbContext db, ICurrentUser currentUser, ILogger<SectorAdminService> logger)
    {
        _db = db;
        _currentUser = currentUser;
        _logger = logger;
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

        return categories
            .Where(c => c.ParentCategoryId == null)
            .OrderBy(c => c.DisplayOrder).ThenBy(c => c.NameEn)
            .Select(c =>
            {
                var mine = rfqSectors.Where(r => r.Roots.Contains(c.Id)).ToList();
                return new SectorGateRow(
                    c.Id, c.Code, c.NameAr, c.NameEn, c.DisplayOrder, c.IsOpen,
                    mine.Count,
                    mine.Select(r => r.BuyerCompanyId).Distinct().Count(),
                    productRoots.Count(r => r == c.Id));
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
