using DealZone.Domain.Deals;

namespace DealZone.Application.Admin.DTOs;

/// <summary>Where the effective values come from: the admin table, the configuration fallback, or nowhere (not set).</summary>
public static class CommissionSource
{
    public const string Table = "table";
    public const string Config = "config";
    public const string None = "none";
}

/// <summary>Effective commission values. All nullable: nothing is decided yet.</summary>
public record CommissionValues(decimal? RatePercent, decimal? MinAmount, decimal? MaxAmount, int? FreeDeals, string Source);

public record CommissionSettingsResponse(
    decimal? RatePercent,
    decimal? MinAmount,
    decimal? MaxAmount,
    int? FreeDeals,
    string Source,
    /// <summary>The Features:Commission flag. While false nothing is charged or computed; only deal values are recorded.</summary>
    bool FeatureEnabled,
    DateTimeOffset? UpdatedAtUtc);

public record UpdateCommissionSettingsRequest(decimal? RatePercent, decimal? MinAmount, decimal? MaxAmount, int? FreeDeals);

public record CommissionAuditRow(Guid Id, Guid? ChangedByUserId, DateTimeOffset ChangedAtUtc, string BeforeJson, string AfterJson);

public interface ICommissionSettingsProvider
{
    /// <summary>Table first; the configuration only when the table has no row yet.</summary>
    Task<CommissionValues> GetEffectiveAsync(CancellationToken cancellationToken = default);
}

public interface ICommissionAdminService
{
    Task<CommissionSettingsResponse> GetAsync(CancellationToken cancellationToken = default);
    Task<CommissionSettingsResponse> UpdateAsync(UpdateCommissionSettingsRequest request, CancellationToken cancellationToken = default);
    Task<IReadOnlyList<CommissionAuditRow>> ListAuditAsync(int take, CancellationToken cancellationToken = default);
}

public interface ICommissionRecorder
{
    /// <summary>
    /// Adds (not saves) the commission record of a deal that reached Delivered. Idempotent per deal.
    /// The caller saves, so the record commits with the status change.
    /// </summary>
    Task EnsureRecordAsync(Deal deal, CancellationToken cancellationToken = default);
}
