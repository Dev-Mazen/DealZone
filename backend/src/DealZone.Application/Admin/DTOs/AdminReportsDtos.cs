using DealZone.Application.Common.Models;
using DealZone.Domain.Deals;

namespace DealZone.Application.Admin.DTOs;

/// <summary>Filters of the "RFQs with no quote" list. Both optional.</summary>
public record NoQuoteRfqFilter(string? SectorCode = null, string? GovernorateCode = null, int PageNumber = 1, int PageSize = 20);

/// <summary>
/// A published RFQ that got no quote within the configured number of hours. No contact data: the buyer is a trade name only.
/// </summary>
public record NoQuoteRfqRow(
    Guid RfqId,
    string RfqNumber,
    string? SectorCode,
    string? SectorNameAr,
    string? SectorNameEn,
    string? GovernorateCode,
    string GovernorateName,
    string BuyerTradeName,
    DateTimeOffset PublishedAtUtc,
    int AgeHours);

public record NoQuoteRfqResponse(int ThresholdHours, PagedResult<NoQuoteRfqRow> Items);

/// <summary>Deal log filters. Dates are inclusive (UTC) and apply to the deal's creation date.</summary>
public record DealLogFilter(
    string? SectorCode = null,
    string? GovernorateCode = null,
    OrderStatus? Status = null,
    DateTimeOffset? FromUtc = null,
    DateTimeOffset? ToUtc = null,
    int PageNumber = 1,
    int PageSize = 20);

/// <summary>One deal with its value. Trade names only: never a phone, address, email or legal name.</summary>
public record DealLogRow(
    Guid DealId,
    string DealNumber,
    string? SectorCode,
    string? SectorNameAr,
    string? SectorNameEn,
    string? GovernorateCode,
    string GovernorateName,
    string BuyerTradeName,
    string SupplierTradeName,
    decimal Value,
    string Currency,
    OrderStatus Status,
    DateTimeOffset CreatedAtUtc,
    DateTimeOffset? ConfirmedAtUtc,
    DateTimeOffset? CompletedAtUtc);

public record DealLogResponse(decimal TotalValue, PagedResult<DealLogRow> Items);

public record AdminDashboardCounters(
    /// <summary>RFQs submitted in the last <see cref="NewRfqsWindowDays"/> days.</summary>
    int NewRfqs,
    int NewRfqsWindowDays,
    IReadOnlyDictionary<string, int> DealsByStatus,
    int PendingVerifications,
    int OpenDisputes,
    int NoQuoteRfqs,
    int NoQuoteThresholdHours);

public interface IAdminReportsService
{
    Task<NoQuoteRfqResponse> ListNoQuoteRfqsAsync(NoQuoteRfqFilter filter, CancellationToken cancellationToken = default);
    Task<DealLogResponse> ListDealLogAsync(DealLogFilter filter, CancellationToken cancellationToken = default);
    /// <summary>The whole filtered deal log as UTF-8 CSV (with BOM). Trade names only, no contact data.</summary>
    Task<byte[]> ExportDealLogCsvAsync(DealLogFilter filter, CancellationToken cancellationToken = default);
    Task<AdminDashboardCounters> GetCountersAsync(CancellationToken cancellationToken = default);
}
