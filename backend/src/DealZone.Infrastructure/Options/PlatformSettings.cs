namespace DealZone.Infrastructure.Options;

/// <summary>
/// P2 D-08: values that used to be written in the code. Defaults are the old hard-coded values, so nothing changes
/// until configuration says otherwise. (The database column defaults stay as they are.)
/// </summary>
public class PlatformSettings
{
    public const string SectionName = "Platform";

    /// <summary>ISO currency code used when a request, product or order gives none.</summary>
    public string Currency { get; set; } = "EGP";

    /// <summary>The requested currency (upper-cased), or the platform currency when none was given.</summary>
    public string CurrencyOr(string? requested) =>
        string.IsNullOrWhiteSpace(requested)
            ? (string.IsNullOrWhiteSpace(Currency) ? "EGP" : Currency.Trim().ToUpperInvariant())
            : requested.Trim().ToUpperInvariant();
}

/// <summary>RFQ rules (configuration section <c>Rfq</c>).</summary>
public class RfqSettings
{
    public const string SectionName = "Rfq";

    /// <summary>Days a reopened RFQ stays open for quotes.</summary>
    public int ReopenDays { get; set; } = 7;

    public int EffectiveReopenDays => ReopenDays > 0 ? ReopenDays : 7;

    /// <summary>Days a waiting (closed-sector) demand stays open for quotes once the buyer confirms it after the sector opened.</summary>
    public int ConfirmedDemandDays { get; set; } = 7;

    public int EffectiveConfirmedDemandDays => ConfirmedDemandDays > 0 ? ConfirmedDemandDays : 7;
}

/// <summary>Direct purchase rules (configuration section <c>DirectPurchase</c>).</summary>
public class DirectPurchaseSettings
{
    public const string SectionName = "DirectPurchase";

    /// <summary>Days the supplier has to answer a direct order before it expires.</summary>
    public int ValidityDays { get; set; } = 30;

    public int EffectiveValidityDays => ValidityDays > 0 ? ValidityDays : 30;
}
