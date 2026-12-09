namespace DealZone.Application.Admin.DTOs;

/// <summary>
/// RFQs per delivery governorate and the share that received at least one quote.
/// Code is null for the "unmapped" row (old free text that didn't map to a governorate; RawName shows it).
/// </summary>
public record GovernorateRfqStatRow(
    string? Code,
    string? NameAr,
    string? NameEn,
    string? RawName,
    int RfqCount,
    int RfqsWithQuotes,
    decimal? QuotedSharePercent);

public record GovernorateRfqStatsResponse(
    DateTimeOffset? FromUtc,
    DateTimeOffset? ToUtc,
    string? SectorCode,
    int TotalRfqs,
    int TotalWithQuotes,
    IReadOnlyList<GovernorateRfqStatRow> Rows);

public interface IGovernorateStatsService
{
    /// <param name="sectorCode">Root category / sector code (e.g. TEXTILES); null = all sectors.</param>
    Task<GovernorateRfqStatsResponse> GetRfqStatsAsync(DateTimeOffset? fromUtc, DateTimeOffset? toUtc, string? sectorCode, CancellationToken cancellationToken = default);
}
