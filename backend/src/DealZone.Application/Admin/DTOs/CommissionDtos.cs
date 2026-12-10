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
public record CommissionValues(
    decimal? RatePercent, decimal? MinAmount, decimal? MaxAmount, int? FreeDeals, string Source,
    /// <summary>The admin on/off switch; null = follow the configuration flag.</summary>
    bool? EnabledOverride = null,
    /// <summary>Is the company VAT-registered? While false no VAT is added anywhere.</summary>
    bool VatRegistered = false,
    /// <summary>Effective VAT rate in percent (admin value, else configuration, else the system default). Used only when registered.</summary>
    decimal VatRatePercent = 0m)
{
    /// <summary>The commission is ON when the admin switch says so, else when the configuration flag is ON.</summary>
    public bool IsEnabled(bool configFlag) => EnabledOverride ?? configFlag;
}

public record CommissionSettingsResponse(
    decimal? RatePercent,
    decimal? MinAmount,
    decimal? MaxAmount,
    int? FreeDeals,
    string Source,
    /// <summary>Effective state: the admin switch, else the Features:Commission flag. While false nothing is charged or computed; only deal values are recorded.</summary>
    bool FeatureEnabled,
    DateTimeOffset? UpdatedAtUtc,
    /// <summary>The admin switch itself (null = following the configuration flag).</summary>
    bool? CommissionEnabled = null,
    bool VatRegistered = false,
    decimal VatRatePercent = 0m);

public record UpdateCommissionSettingsRequest(
    decimal? RatePercent, decimal? MinAmount, decimal? MaxAmount, int? FreeDeals,
    bool? CommissionEnabled = null, bool VatRegistered = false, decimal? VatRatePercent = null);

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
