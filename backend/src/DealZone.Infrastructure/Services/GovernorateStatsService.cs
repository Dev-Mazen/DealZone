using DealZone.Application.Admin.DTOs;
using DealZone.Application.Common.Interfaces;
using DealZone.Domain.Offers;
using DealZone.Domain.Rfqs;
using DealZone.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;

namespace DealZone.Infrastructure.Services;

/// <summary>
/// Admin KPI: per governorate, how many RFQs were submitted and the share that received at least one quote.
/// Counts submitted RFQs (not drafts, not deleted), dated by publication (or creation). A quote counts unless withdrawn.
/// Every active governorate is listed, also with zero RFQs, so gaps are visible.
/// </summary>
public class GovernorateStatsService : IGovernorateStatsService
{
    private readonly DealZoneDbContext _db;
    private readonly IGovernorateDirectory _governorates;

    public GovernorateStatsService(DealZoneDbContext db, IGovernorateDirectory governorates)
    {
        _db = db;
        _governorates = governorates;
    }

    public async Task<GovernorateRfqStatsResponse> GetRfqStatsAsync(DateTimeOffset? fromUtc, DateTimeOffset? toUtc, string? sectorCode, CancellationToken cancellationToken = default)
    {
        var query = _db.Rfqs.AsNoTracking().Where(r => !r.IsDeleted && r.Status != RfqStatus.Draft);
        if (fromUtc.HasValue) query = query.Where(r => (r.PublishedAtUtc ?? r.CreatedAtUtc) >= fromUtc.Value);
        if (toUtc.HasValue) query = query.Where(r => (r.PublishedAtUtc ?? r.CreatedAtUtc) < toUtc.Value);

        var rows = await query.Select(r => new
        {
            r.DeliveryGovernorateCode,
            r.DeliveryGovernorate,
            CategoryId = r.TargetCategoryId ?? r.Items.Select(i => (Guid?)i.CategoryId).FirstOrDefault(),
            HasQuote = r.Offers.Any(o => o.Status != OfferStatus.Withdrawn),
        }).ToListAsync(cancellationToken);

        if (!string.IsNullOrWhiteSpace(sectorCode))
        {
            var categories = await _db.MaterialCategories.AsNoTracking()
                .Select(c => new { c.Id, c.ParentCategoryId, c.Code }).ToListAsync(cancellationToken);
            var parentOf = categories.ToDictionary(c => c.Id, c => c.ParentCategoryId);
            var codeOf = categories.ToDictionary(c => c.Id, c => c.Code);
            string? SectorOf(Guid? id)
            {
                if (id is null || !parentOf.ContainsKey(id.Value)) return null;
                var current = id.Value;
                for (var d = 0; d < 32 && parentOf[current] is Guid p && parentOf.ContainsKey(p); d++) current = p;
                return codeOf[current];
            }
            rows = rows.Where(r => string.Equals(SectorOf(r.CategoryId), sectorCode.Trim(), StringComparison.OrdinalIgnoreCase)).ToList();
        }

        var result = new List<GovernorateRfqStatRow>();
        foreach (var g in _governorates.GetActive())
        {
            var mine = rows.Where(r => r.DeliveryGovernorateCode == g.Code).ToList();
            result.Add(Row(g.Code, g.NameAr, g.NameEn, null, mine.Count, mine.Count(r => r.HasQuote)));
        }
        foreach (var unmapped in rows.Where(r => r.DeliveryGovernorateCode == null).GroupBy(r => r.DeliveryGovernorate.Trim()))
            result.Add(Row(null, null, null, unmapped.Key, unmapped.Count(), unmapped.Count(r => r.HasQuote)));

        var ordered = result.OrderByDescending(r => r.RfqCount).ThenBy(r => r.Code == null).ToList();
        return new GovernorateRfqStatsResponse(fromUtc, toUtc, string.IsNullOrWhiteSpace(sectorCode) ? null : sectorCode.Trim(),
            rows.Count, rows.Count(r => r.HasQuote), ordered);
    }

    private static GovernorateRfqStatRow Row(string? code, string? ar, string? en, string? raw, int count, int quoted) =>
        new(code, ar, en, raw, count, quoted, count == 0 ? null : Math.Round(quoted * 100m / count, 1));
}
