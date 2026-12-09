namespace DealZone.Infrastructure.Options;

/// <summary>
/// Payment information settings. DealZone never processes or holds money: these values only drive
/// the amounts shown to the parties and the helper texts. Change them in configuration, not in code.
/// </summary>
public class PaymentSettings
{
    public const string SectionName = "Payments";

    /// <summary>Deposit share of the PO total, in percent (1–100). Default 30.</summary>
    public decimal DepositPercent { get; set; } = 30m;

    /// <summary>InstaPay limit per transaction (EGP). Above it the UI shows a helper text; nothing is blocked.</summary>
    public decimal InstaPayPerTransactionLimit { get; set; } = 70_000m;

    /// <summary>InstaPay daily limit (EGP), shown in the same helper text.</summary>
    public decimal InstaPayDailyLimit { get; set; } = 120_000m;

    /// <summary>Maximum receipt file size in bytes. Default 5 MB.</summary>
    public long MaxReceiptSizeBytes { get; set; } = 5 * 1024 * 1024;

    /// <summary>The configured deposit percent, clamped to 1–100 so a bad setting can't break the flow.</summary>
    public decimal EffectiveDepositPercent => Math.Clamp(DepositPercent, 1m, 100m);

    /// <summary>The deposit % of an order: the one in the chosen quote, else the global default (item 13).</summary>
    public decimal DepositPercentFor(decimal? orderDepositPercent) =>
        orderDepositPercent is { } p ? Math.Clamp(p, 1m, 100m) : EffectiveDepositPercent;
}
