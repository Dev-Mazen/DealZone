using DealZone.Domain.Deals;
using DealZone.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;

namespace DealZone.Infrastructure.Services;

/// <summary>
/// P2 L-02: the number a person sees for an order. Once a purchase order exists it is the PO number (DZ-0001);
/// before that, the internal deal number. Stored numbers never change: the deal number stays as the secondary reference.
/// </summary>
internal static class OrderReference
{
    public static async Task<string> NumberAsync(DealZoneDbContext db, Deal deal, CancellationToken ct = default)
    {
        var po = await db.PurchaseOrders.AsNoTracking()
            .Where(p => p.DealId == deal.Id && p.Status == PurchaseOrderStatus.Active)
            .Select(p => p.Number)
            .FirstOrDefaultAsync(ct);
        return string.IsNullOrWhiteSpace(po) ? deal.DealNumber : po;
    }

    /// <summary>Active PO number per deal id (deals without one are absent).</summary>
    public static async Task<Dictionary<Guid, string>> NumbersAsync(DealZoneDbContext db, IEnumerable<Guid> dealIds, CancellationToken ct = default)
    {
        var ids = dealIds.Distinct().ToList();
        if (ids.Count == 0) return [];
        var rows = await db.PurchaseOrders.AsNoTracking()
            .Where(p => ids.Contains(p.DealId) && p.Status == PurchaseOrderStatus.Active)
            .Select(p => new { p.DealId, p.Number })
            .ToListAsync(ct);
        return rows.GroupBy(r => r.DealId).ToDictionary(g => g.Key, g => g.First().Number);
    }
}
