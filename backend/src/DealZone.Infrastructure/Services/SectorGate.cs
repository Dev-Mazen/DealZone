using System.Linq.Expressions;
using DealZone.Domain.Exceptions;
using DealZone.Domain.Companies;
using DealZone.Infrastructure.Options;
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

    /// <summary>True when the category belongs to a closed sector: its products are hidden and cannot be bought or negotiated.</summary>
    public static async Task<bool> IsCategoryClosedAsync(DealZoneDbContext db, Guid categoryId, CancellationToken ct = default)
        => (await ClosedCategoryIdsAsync(db, ct)).Contains(categoryId);

    /// <summary>
    /// A company that has a sector (chosen at onboarding) can only list products and request quotes in that sector.
    /// A company with no sector (older rows) is not restricted. Throws a coded validation error otherwise.
    /// </summary>
    public static async Task EnsureInCompanySectorAsync(
        DealZoneDbContext db, Guid? companySectorId, IEnumerable<Guid> categoryIds, CancellationToken ct = default)
    {
        var wanted = categoryIds.Where(id => id != Guid.Empty).Distinct().ToList();
        if (!companySectorId.HasValue || wanted.Count == 0) return;

        var rows = await db.MaterialCategories.AsNoTracking()
            .Select(c => new { c.Id, c.ParentCategoryId })
            .ToListAsync(ct);
        var parent = rows.ToDictionary(r => r.Id, r => r.ParentCategoryId);
        foreach (var id in wanted)
        {
            if (!parent.ContainsKey(id)) continue; // unknown ids are reported as not found by the caller
            var current = id;
            for (var depth = 0; depth < 32 && parent.TryGetValue(current, out var p) && p.HasValue; depth++)
                current = p.Value;
            if (current != companySectorId.Value)
                throw new DealZone.Application.Common.Exceptions.ValidationException(
                    "CategoryId", "This category does not belong to your company's sector.",
                    DealZone.Domain.Exceptions.ErrorCodes.CategoryOutsideCompanySector)
                    .WithCode(DealZone.Domain.Exceptions.ErrorCodes.CategoryOutsideCompanySector);
        }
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

    // ----- Suppliers: a supplier belongs to a sector through the configured keywords (Routing:SectorKeywords) -----

    /// <summary>Keywords of the closed sectors and of the open ones, read from the sector table + configuration.</summary>
    public sealed record SectorKeywords(IReadOnlyList<string> Closed, IReadOnlyList<string> Open)
    {
        public static readonly SectorKeywords None = new([], []);

        public bool AnyClosed => Closed.Count > 0;

        /// <summary>A company is in a closed sector when it matches a closed sector and no open one ("Textiles &amp; Food" stays).</summary>
        public bool IsInClosedSector(string? industrySector)
        {
            if (!AnyClosed || string.IsNullOrWhiteSpace(industrySector)) return false;
            var text = industrySector.ToLowerInvariant();
            return Closed.Any(text.Contains) && !Open.Any(text.Contains);
        }
    }

    public static async Task<SectorKeywords> KeywordsAsync(DealZoneDbContext db, RoutingSettings? settings, CancellationToken ct = default)
    {
        if (settings is null || settings.SectorKeywords.Count == 0) return SectorKeywords.None;
        var roots = await db.MaterialCategories.AsNoTracking()
            .Where(c => c.ParentCategoryId == null)
            .Select(c => new { c.Code, c.IsOpen })
            .ToListAsync(ct);
        List<string> Words(bool open) => roots.Where(r => r.IsOpen == open)
            .SelectMany(r => settings.SectorKeywords.TryGetValue(r.Code, out var w) ? w : [])
            .Where(w => !string.IsNullOrWhiteSpace(w))
            .Select(w => w.Trim().ToLowerInvariant())
            .Distinct().ToList();
        return new SectorKeywords(Words(false), Words(true));
    }

    /// <summary>Keywords of one sector (root code), for the directory sector filter.</summary>
    public static IReadOnlyList<string> KeywordsOf(RoutingSettings? settings, string sectorCode)
        => settings is not null && settings.SectorKeywords.TryGetValue(sectorCode.Trim(), out var w)
            ? w.Where(x => !string.IsNullOrWhiteSpace(x)).Select(x => x.Trim().ToLowerInvariant()).Distinct().ToList()
            : [];

    /// <summary>EF form of <see cref="SectorKeywords.IsInClosedSector"/>, negated: the company may be listed.</summary>
    public static Expression<Func<Company, bool>> NotInClosedSector(SectorKeywords k)
    {
        var closed = DeclaresAny(k.Closed);
        var open = DeclaresAny(k.Open);
        var c = closed.Parameters[0];
        var openBody = new ParameterReplacer(open.Parameters[0], c).Visit(open.Body);
        return Expression.Lambda<Func<Company, bool>>(Expression.OrElse(Expression.Not(closed.Body), openBody), c);
    }

    private sealed class ParameterReplacer(ParameterExpression from, Expression to) : ExpressionVisitor
    {
        protected override Expression VisitParameter(ParameterExpression node) => node == from ? to : base.VisitParameter(node);
    }

    /// <summary>EF predicate: the company's declared industry contains any of the keywords.</summary>
    public static Expression<Func<Company, bool>> DeclaresAny(IReadOnlyList<string> keywords)
    {
        var c = Expression.Parameter(typeof(Company), "c");
        var lower = Expression.Call(Expression.Property(c, nameof(Company.IndustrySector)), nameof(string.ToLower), Type.EmptyTypes);
        var contains = typeof(string).GetMethod(nameof(string.Contains), [typeof(string)])!;
        Expression body = Expression.Constant(false);
        foreach (var k in keywords)
            body = Expression.OrElse(body, Expression.Call(lower, contains, Expression.Constant(k)));
        return Expression.Lambda<Func<Company, bool>>(body, c);
    }
}

/// <summary>
/// The one status mapping for how an RFQ is shown to its buyer. The stored <see cref="RfqStatus"/> stays as it is; a
/// demand stored while its sector was closed gets a display status of its own until the buyer confirms it.
/// Add a state here (not as string checks in the UI) when a new one is needed.
/// </summary>
public static class RfqDisplayStatus
{
    public const string WaitingForSector = "WaitingForSector";
    public const string WaitingForConfirmation = "WaitingForConfirmation";

    public static string Of(DealZone.Domain.Rfqs.Rfq rfq)
    {
        if (rfq.Status == DealZone.Domain.Rfqs.RfqStatus.Published && rfq.IsWaitingForSector)
            return rfq.DemandSectorOpenedAtUtc.HasValue ? WaitingForConfirmation : WaitingForSector;
        return rfq.Status.ToString();
    }
}
