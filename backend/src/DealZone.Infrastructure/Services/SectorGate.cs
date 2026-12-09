using DealZone.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;

namespace DealZone.Infrastructure.Services;

/// <summary>
/// The sector gate: a sector is a root material category. When its <c>IsOpen</c> flag is off it is hidden from the
/// marketplace and never routed to suppliers, but RFQs for it are still stored (demand test).
/// The category tree is small, so it is read in one narrow query.
/// </summary>
internal static class SectorGate
{
    /// <summary>Ids of every category that belongs to a closed sector (the root itself and its descendants).</summary>
    public static async Task<HashSet<Guid>> ClosedCategoryIdsAsync(DealZoneDbContext db, CancellationToken ct = default)
    {
        var rows = await db.MaterialCategories.AsNoTracking()
            .Select(c => new { c.Id, c.ParentCategoryId, c.IsOpen })
            .ToListAsync(ct);
        return ClosedIds(rows.Select(r => (r.Id, r.ParentCategoryId, r.IsOpen)));
    }

    public static HashSet<Guid> ClosedIds(IEnumerable<(Guid Id, Guid? ParentId, bool IsOpen)> rows)
    {
        var list = rows.ToList();
        var parent = list.ToDictionary(r => r.Id, r => r.ParentId);
        var open = list.ToDictionary(r => r.Id, r => r.IsOpen);
        var closed = new HashSet<Guid>();
        foreach (var r in list)
        {
            var current = r.Id;
            for (var depth = 0; depth < 32 && parent.TryGetValue(current, out var p) && p.HasValue; depth++)
                current = p.Value;
            if (!open[current]) closed.Add(r.Id);
        }
        return closed;
    }

    /// <summary>True when the RFQ has categories and none of them belongs to an open sector.</summary>
    public static bool IsRfqInClosedSector(IEnumerable<Guid> rfqCategoryIds, HashSet<Guid> closedCategoryIds)
    {
        var ids = rfqCategoryIds.Distinct().ToList();
        return ids.Count > 0 && ids.All(closedCategoryIds.Contains);
    }
}
