using DealZone.Application.Admin.DTOs;
using DealZone.Application.Common.Exceptions;
using DealZone.Application.Common.Interfaces;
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
