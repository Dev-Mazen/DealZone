using DealZone.Application.Common.Interfaces;
using DealZone.Domain.Companies;
using DealZone.Infrastructure.Options;
using DealZone.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;

namespace DealZone.Infrastructure.Services;

/// <summary>
/// Routes an open RFQ only to verified (Approved, active) supplier companies that match it:
/// 1) closest: suppliers with active catalog products in the RFQ's exact categories;
/// 2) widen: other verified suppliers in the same sector (same root category), detected from
///    their products or from their configured industry-sector keywords.
/// No schema change: uses existing categories, catalog products and Company.IndustrySector.
/// </summary>
public class RfqSupplierRouter : IRfqSupplierRouter
{
    private readonly DealZoneDbContext _context;
    private readonly RoutingSettings _settings;
    private readonly ILogger<RfqSupplierRouter> _logger;

    public RfqSupplierRouter(DealZoneDbContext context, IOptions<RoutingSettings> options, ILogger<RfqSupplierRouter> logger)
    {
        _context = context;
        _settings = options.Value;
        _logger = logger;
    }

    public async Task<IReadOnlyList<Guid>> SelectSuppliersAsync(Guid rfqId, CancellationToken cancellationToken = default)
    {
        var max = Math.Max(0, _settings.MaxSuppliersPerRfq);
        if (max == 0) return [];

        var rfq = await _context.Rfqs
            .AsNoTracking()
            .Include(r => r.Items)
            .FirstOrDefaultAsync(r => r.Id == rfqId, cancellationToken);
        if (rfq is null) return [];

        var rfqCategoryIds = rfq.Items.Select(i => i.CategoryId).ToHashSet();
        if (rfq.TargetCategoryId.HasValue) rfqCategoryIds.Add(rfq.TargetCategoryId.Value);

        // The category tree is small: load it once and resolve each category's root (= sector).
        var categories = await _context.MaterialCategories
            .AsNoTracking()
            .Select(c => new { c.Id, c.ParentCategoryId, c.Code })
            .ToListAsync(cancellationToken);
        var parentOf = categories.ToDictionary(c => c.Id, c => c.ParentCategoryId);
        var codeOf = categories.ToDictionary(c => c.Id, c => c.Code);

        Guid RootOf(Guid id)
        {
            var current = id;
            for (var depth = 0; depth < 32 && parentOf.TryGetValue(current, out var parent) && parent.HasValue; depth++)
                current = parent.Value;
            return current;
        }

        var sectorRootIds = rfqCategoryIds.Where(parentOf.ContainsKey).Select(RootOf).ToHashSet();
        if (sectorRootIds.Count == 0)
        {
            _logger.LogWarning("RFQ {RfqId} has no known category; it is not routed to any supplier.", rfqId);
            return [];
        }

        // Sector gate: never route into a closed sector.
        var closedRoots = await _context.MaterialCategories.AsNoTracking()
            .Where(c => c.ParentCategoryId == null && !c.IsOpen)
            .Select(c => c.Id)
            .ToListAsync(cancellationToken);
        sectorRootIds.ExceptWith(closedRoots);
        if (sectorRootIds.Count == 0)
        {
            _logger.LogInformation("RFQ {RfqId} is only in closed sectors; it is not routed.", rfqId);
            return [];
        }
        var sectorCategoryIds = categories.Where(c => sectorRootIds.Contains(RootOf(c.Id))).Select(c => c.Id).ToHashSet();

        var eligibleIds = await _context.Companies
            .AsNoTracking()
            .Where(c => c.IsActive && !c.IsDeleted
                        && c.VerificationStatus == CompanyVerificationStatus.Approved
                        && c.CompanyType == CompanyType.Supplier
                        && c.Id != rfq.BuyerCompanyId)
            .Select(c => new { c.Id, c.IndustrySector })
            .ToListAsync(cancellationToken);
        var eligibleSet = eligibleIds.Select(c => c.Id).ToHashSet();

        var products = await _context.CatalogProducts
            .AsNoTracking()
            .Where(p => p.IsActive && !p.IsArchived && sectorCategoryIds.Contains(p.CategoryId))
            .Select(p => new { p.SupplierCompanyId, p.CategoryId })
            .ToListAsync(cancellationToken);
        products = products.Where(p => eligibleSet.Contains(p.SupplierCompanyId)).ToList();

        // 1) Closest: same exact category, most matching products first.
        var exact = products
            .Where(p => rfqCategoryIds.Contains(p.CategoryId))
            .GroupBy(p => p.SupplierCompanyId)
            .OrderByDescending(g => g.Count())
            .ThenBy(g => g.Key)
            .Select(g => g.Key);

        // 2) Widen by sector: products anywhere in the same sector...
        var sectorByProducts = products.Select(p => p.SupplierCompanyId).Distinct().OrderBy(id => id);

        // ...or a declared industry sector that matches the sector's configured keywords.
        var keywords = sectorRootIds
            .Select(id => codeOf[id])
            .SelectMany(code => _settings.SectorKeywords.TryGetValue(code, out var words) ? words : [])
            .Where(w => !string.IsNullOrWhiteSpace(w))
            .Select(w => w.Trim().ToLowerInvariant())
            .Distinct()
            .ToList();
        var sectorByDeclared = eligibleIds
            .Where(c => keywords.Count > 0 && !string.IsNullOrWhiteSpace(c.IndustrySector)
                        && keywords.Any(k => c.IndustrySector.ToLowerInvariant().Contains(k)))
            .Select(c => c.Id)
            .OrderBy(id => id);

        return exact.Concat(sectorByProducts).Concat(sectorByDeclared)
            .Distinct()
            .Take(max)
            .ToList();
    }
}
