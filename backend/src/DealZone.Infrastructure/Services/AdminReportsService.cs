using System.Globalization;
using System.Text;
using DealZone.Application.Admin.DTOs;
using DealZone.Application.Common.Interfaces;
using DealZone.Application.Common.Models;
using DealZone.Domain.Companies;
using DealZone.Domain.Deals;
using DealZone.Domain.Offers;
using DealZone.Domain.Rfqs;
using DealZone.Infrastructure.Options;
using DealZone.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;

namespace DealZone.Infrastructure.Services;

/// <summary>
/// Admin lists and counters: RFQs without quotes, the deal log (with CSV) and the dashboard numbers.
/// Everything here is trade names and numbers only: never a phone, address, e-mail or legal name.
/// </summary>
public class AdminReportsService : IAdminReportsService
{
    private readonly DealZoneDbContext _db;
    private readonly IDateTimeProvider _clock;
    private readonly AdminReportSettings _settings;

    public AdminReportsService(DealZoneDbContext db, IDateTimeProvider clock, IOptions<AdminReportSettings> settings)
    {
        _db = db;
        _clock = clock;
        _settings = settings.Value;
    }

    private int NoQuoteHours => Math.Max(1, _settings.NoQuoteHours);

    // ---- sector resolution (root of the category tree) ----

    private sealed record SectorInfo(string Code, string NameAr, string NameEn);

    private async Task<Func<Guid?, SectorInfo?>> SectorResolverAsync(CancellationToken ct)
    {
        var categories = await _db.MaterialCategories.AsNoTracking()
            .Select(c => new { c.Id, c.ParentCategoryId, c.Code, c.NameAr, c.NameEn })
            .ToListAsync(ct);
        var byId = categories.ToDictionary(c => c.Id);
        return id =>
        {
            if (id is null || !byId.TryGetValue(id.Value, out var current)) return null;
            for (var d = 0; d < 32 && current.ParentCategoryId.HasValue && byId.TryGetValue(current.ParentCategoryId.Value, out var p); d++)
                current = p;
            return new SectorInfo(current.Code, current.NameAr, current.NameEn);
        };
    }

    private static bool SectorMatches(SectorInfo? sector, string? sectorCode) =>
        string.IsNullOrWhiteSpace(sectorCode)
        || (sector != null && string.Equals(sector.Code, sectorCode.Trim(), StringComparison.OrdinalIgnoreCase));

    // ---- RFQs with no quote ----

    public async Task<NoQuoteRfqResponse> ListNoQuoteRfqsAsync(NoQuoteRfqFilter filter, CancellationToken cancellationToken = default)
    {
        var page = Math.Max(1, filter.PageNumber);
        var size = Math.Clamp(filter.PageSize, 1, 100);
        var now = _clock.UtcNow;
        var cutoff = now.AddHours(-NoQuoteHours);

        // Closed-sector RFQs are the demand test (never routed, never quoted): they have their own list.
        var query = _db.Rfqs.AsNoTracking().Where(r =>
            !r.IsDeleted && r.Status == RfqStatus.Published && !r.ClosedSectorDemand
            && (r.PublishedAtUtc ?? r.CreatedAtUtc) <= cutoff
            && !r.Offers.Any(o => o.Status != OfferStatus.Withdrawn));
        if (!string.IsNullOrWhiteSpace(filter.GovernorateCode))
        {
            var g = filter.GovernorateCode.Trim();
            query = query.Where(r => r.DeliveryGovernorateCode == g);
        }

        var rows = await query.OrderBy(r => r.PublishedAtUtc ?? r.CreatedAtUtc)
            .Select(r => new
            {
                r.Id, r.RfqNumber, r.DeliveryGovernorateCode, r.DeliveryGovernorate,
                BuyerTradeName = r.BuyerCompany!.TradeName,
                At = r.PublishedAtUtc ?? r.CreatedAtUtc,
                CategoryId = r.TargetCategoryId ?? r.Items.Select(i => (Guid?)i.CategoryId).FirstOrDefault(),
            })
            .ToListAsync(cancellationToken);

        var sectorOf = await SectorResolverAsync(cancellationToken);
        var list = rows
            .Select(r => (Row: r, Sector: sectorOf(r.CategoryId)))
            .Where(x => SectorMatches(x.Sector, filter.SectorCode))
            .Select(x => new NoQuoteRfqRow(
                x.Row.Id, x.Row.RfqNumber, x.Sector?.Code, x.Sector?.NameAr, x.Sector?.NameEn,
                x.Row.DeliveryGovernorateCode, x.Row.DeliveryGovernorate, x.Row.BuyerTradeName,
                x.Row.At, (int)Math.Floor((now - x.Row.At).TotalHours)))
            .ToList();

        var paged = list.Skip((page - 1) * size).Take(size).ToList();
        return new NoQuoteRfqResponse(NoQuoteHours, PagedResult<NoQuoteRfqRow>.Create(paged, page, size, list.Count));
    }

    // ---- deal log ----

    private async Task<List<DealLogRow>> LoadDealLogAsync(DealLogFilter filter, CancellationToken ct)
    {
        var query = _db.Deals.AsNoTracking();
        if (filter.Status.HasValue) query = query.Where(d => d.Status == filter.Status.Value);
        if (filter.FromUtc.HasValue) query = query.Where(d => d.CreatedAtUtc >= filter.FromUtc.Value);
        if (filter.ToUtc.HasValue) query = query.Where(d => d.CreatedAtUtc <= filter.ToUtc.Value);
        if (!string.IsNullOrWhiteSpace(filter.GovernorateCode))
        {
            var g = filter.GovernorateCode.Trim();
            query = query.Where(d => (d.Rfq != null ? d.Rfq.DeliveryGovernorateCode : d.BuyerCompany!.GovernorateCode) == g);
        }

        // Narrow projection: names are trade names, never contact columns.
        var rows = await query.OrderByDescending(d => d.CreatedAtUtc)
            .Select(d => new
            {
                d.Id, d.DealNumber, d.AgreedPrice, d.Currency, d.Status, d.CreatedAtUtc, d.ConfirmedAtUtc, d.CompletedAtUtc,
                BuyerTradeName = d.BuyerCompany!.TradeName,
                SupplierTradeName = d.SupplierCompany!.TradeName,
                GovernorateCode = d.Rfq != null ? d.Rfq.DeliveryGovernorateCode : d.BuyerCompany!.GovernorateCode,
                GovernorateName = d.Rfq != null ? d.Rfq.DeliveryGovernorate : d.BuyerCompany!.Governorate,
                CategoryId = d.Rfq != null
                    ? (d.Rfq.TargetCategoryId ?? d.Rfq.Items.Select(i => (Guid?)i.CategoryId).FirstOrDefault())
                    : d.DirectPurchase != null ? (Guid?)d.DirectPurchase.CatalogProduct.CategoryId
                    : d.ProductNegotiation != null ? (Guid?)d.ProductNegotiation.CatalogProduct.CategoryId
                    : null,
            })
            .ToListAsync(ct);

        var sectorOf = await SectorResolverAsync(ct);
        return rows
            .Select(r => (Row: r, Sector: sectorOf(r.CategoryId)))
            .Where(x => SectorMatches(x.Sector, filter.SectorCode))
            .Select(x => new DealLogRow(
                x.Row.Id, x.Row.DealNumber, x.Sector?.Code, x.Sector?.NameAr, x.Sector?.NameEn,
                x.Row.GovernorateCode, x.Row.GovernorateName, x.Row.BuyerTradeName, x.Row.SupplierTradeName,
                x.Row.AgreedPrice, x.Row.Currency, x.Row.Status, x.Row.CreatedAtUtc, x.Row.ConfirmedAtUtc, x.Row.CompletedAtUtc))
            .ToList();
    }

    public async Task<DealLogResponse> ListDealLogAsync(DealLogFilter filter, CancellationToken cancellationToken = default)
    {
        var page = Math.Max(1, filter.PageNumber);
        var size = Math.Clamp(filter.PageSize, 1, 100);
        var all = await LoadDealLogAsync(filter, cancellationToken);
        var paged = all.Skip((page - 1) * size).Take(size).ToList();
        return new DealLogResponse(all.Sum(r => r.Value), PagedResult<DealLogRow>.Create(paged, page, size, all.Count));
    }

    public async Task<byte[]> ExportDealLogCsvAsync(DealLogFilter filter, CancellationToken cancellationToken = default)
    {
        var all = await LoadDealLogAsync(filter, cancellationToken);
        var sb = new StringBuilder();
        sb.Append((char)0xFEFF); // UTF-8 BOM so Excel reads Arabic names
        sb.AppendLine("DealNumber,Sector,GovernorateCode,Governorate,Buyer,Supplier,Value,Currency,Status,CreatedAt,ConfirmedAt,CompletedAt");
        foreach (var d in all)
        {
            sb.AppendJoin(',',
                Csv(d.DealNumber), Csv(d.SectorCode), Csv(d.GovernorateCode), Csv(d.GovernorateName),
                Csv(d.BuyerTradeName), Csv(d.SupplierTradeName),
                Csv(d.Value.ToString("0.00", CultureInfo.InvariantCulture)), Csv(d.Currency), Csv(d.Status.ToString()),
                Csv(Date(d.CreatedAtUtc)), Csv(Date(d.ConfirmedAtUtc)), Csv(Date(d.CompletedAtUtc)));
            sb.AppendLine();
        }
        return Encoding.UTF8.GetBytes(sb.ToString());
    }

    private static string Date(DateTimeOffset? v) => v?.UtcDateTime.ToString("yyyy-MM-dd HH:mm", CultureInfo.InvariantCulture) ?? string.Empty;

    /// <summary>Quotes the cell and neutralises spreadsheet formulas (a trade name starting with = + - @ must not run).</summary>
    private static string Csv(string? value)
    {
        var v = value ?? string.Empty;
        if (v.Length > 0 && v[0] is '=' or '+' or '-' or '@' or '\t' or '\r') v = "'" + v;
        return "\"" + v.Replace("\"", "\"\"") + "\"";
    }

    // ---- dashboard counters ----

    public async Task<AdminDashboardCounters> GetCountersAsync(CancellationToken cancellationToken = default)
    {
        var now = _clock.UtcNow;
        var since = now.AddDays(-Math.Max(1, _settings.NewRfqsWindowDays));

        var newRfqs = await _db.Rfqs.AsNoTracking().CountAsync(r =>
            !r.IsDeleted && r.Status != RfqStatus.Draft && (r.PublishedAtUtc ?? r.CreatedAtUtc) >= since, cancellationToken);

        var byStatus = await _db.Deals.AsNoTracking().GroupBy(d => d.Status)
            .Select(g => new { Status = g.Key, Count = g.Count() }).ToListAsync(cancellationToken);
        var dealsByStatus = byStatus.OrderBy(x => (int)x.Status).ToDictionary(x => x.Status.ToString(), x => x.Count);

        var queue = new[] { CompanyVerificationStatus.UnderReview, CompanyVerificationStatus.ChangesRequired };
        var pending = await _db.Companies.AsNoTracking().CountAsync(c => queue.Contains(c.VerificationStatus), cancellationToken);

        var openDisputes = await _db.DealDisputes.AsNoTracking().CountAsync(
            d => d.Status == DisputeStatus.Open || d.Status == DisputeStatus.UnderReview, cancellationToken);

        var cutoff = now.AddHours(-NoQuoteHours);
        var noQuote = await _db.Rfqs.AsNoTracking().CountAsync(r =>
            !r.IsDeleted && r.Status == RfqStatus.Published && !r.ClosedSectorDemand
            && (r.PublishedAtUtc ?? r.CreatedAtUtc) <= cutoff
            && !r.Offers.Any(o => o.Status != OfferStatus.Withdrawn), cancellationToken);

        return new AdminDashboardCounters(newRfqs, Math.Max(1, _settings.NewRfqsWindowDays), dealsByStatus,
            pending, openDisputes, noQuote, NoQuoteHours);
    }
}
