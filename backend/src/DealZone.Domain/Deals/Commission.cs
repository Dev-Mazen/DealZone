using DealZone.Domain.Common;

namespace DealZone.Domain.Deals;

/// <summary>
/// The commission settings (a single row, edited by the admin). Every value is nullable and has no default:
/// the rate, the min/max and the number of free deals are business decisions that are not made yet.
/// </summary>
public class CommissionSetting : BaseEntity
{
    public decimal? RatePercent { get; set; }
    public decimal? MinAmount { get; set; }
    public decimal? MaxAmount { get; set; }
    /// <summary>Free deals per supplier company (counted from when the commission is switched ON).</summary>
    public int? FreeDeals { get; set; }
    /// <summary>Admin on/off switch for the commission. Null = follow the <c>Features:Commission</c> configuration flag.</summary>
    public bool? CommissionEnabled { get; set; }
    /// <summary>Is the company registered for VAT? While false no VAT is added anywhere (it applies to the commission only).</summary>
    public bool VatRegistered { get; set; }
    /// <summary>VAT rate in percent, used only when <see cref="VatRegistered"/>. Null = the system default rate.</summary>
    public decimal? VatRatePercent { get; set; }
    public DateTimeOffset? UpdatedAtUtc { get; set; }
    public Guid? UpdatedByUserId { get; set; }
}

/// <summary>Who changed the commission settings, when, and the values before and after (JSON).</summary>
public class CommissionSettingAudit : BaseEntity
{
    public Guid? ChangedByUserId { get; set; }
    public DateTimeOffset ChangedAtUtc { get; set; }
    public string BeforeJson { get; set; } = "{}";
    public string AfterJson { get; set; } = "{}";
}

/// <summary>
/// One row per deal that reached Delivered. A record only: no invoice, no collection, no blocking.
/// When the commission flag was OFF only <see cref="DealValue"/> is kept and <see cref="CommissionAmount"/> is null.
/// </summary>
public class CommissionRecord : BaseEntity
{
    public Guid DealId { get; set; }
    public Deal? Deal { get; set; }
    public Guid SupplierCompanyId { get; set; }
    public decimal DealValue { get; set; }
    public string Currency { get; set; } = "EGP";
    public bool CommissionEnabled { get; set; }
    public decimal? RatePercent { get; set; }
    public decimal? MinAmount { get; set; }
    public decimal? MaxAmount { get; set; }
    public bool IsFreeDeal { get; set; }
    /// <summary>Null when the flag was OFF or no rate is configured; 0 for a free deal.</summary>
    public decimal? CommissionAmount { get; set; }
    public DateTimeOffset RecordedAtUtc { get; set; }
}

/// <summary>Pure commission arithmetic (no flags, no I/O).</summary>
public static class CommissionCalculator
{
    /// <summary>Rate of the total, rounded to 2 decimals, then clamped to [min, max]. Null when no positive rate is set.</summary>
    public static decimal? Compute(decimal total, decimal? ratePercent, decimal? min, decimal? max)
    {
        if (ratePercent is not { } rate || rate <= 0) return null;
        var amount = Math.Round(total * rate / 100m, 2, MidpointRounding.AwayFromZero);
        if (min.HasValue && amount < min.Value) amount = min.Value;
        if (max.HasValue && amount > max.Value) amount = max.Value;
        return amount;
    }
}
