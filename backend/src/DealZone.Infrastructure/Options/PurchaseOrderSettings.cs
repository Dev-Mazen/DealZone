namespace DealZone.Infrastructure.Options;

/// <summary>Purchase order numbering and PDF settings. Change in configuration, not in code.</summary>
public class PurchaseOrderSettings
{
    public const string SectionName = "PurchaseOrders";

    /// <summary>Number prefix, e.g. "DZ-" gives DZ-0001.</summary>
    public string NumberPrefix { get; set; } = "DZ-";

    /// <summary>Minimum digits (zero-padded). The number simply grows past it (DZ-10000).</summary>
    public int NumberPadding { get; set; } = 4;

    /// <summary>
    /// Optional folder with extra .ttf fonts for the PDF (in addition to the embedded ones in Documents/Fonts).
    /// The Arabic PDF needs a font with Arabic glyphs; without one it is refused rather than rendered broken.
    /// </summary>
    public string? FontDirectory { get; set; }
}

/// <summary>Commission settings. The rate is not decided: no default number. Only used when the "Commission" flag is ON.</summary>
public class CommissionSettings
{
    public const string SectionName = "Commission";

    /// <summary>Commission rate in percent of the order total. Null = not configured (no commission line).</summary>
    public decimal? RatePercent { get; set; }
    public decimal? MinAmount { get; set; }
    public decimal? MaxAmount { get; set; }
    public int? FreeDeals { get; set; }
    /// <summary>Fallback until the admin saves the settings. The company is not registered for VAT yet: no VAT is added.</summary>
    public bool VatRegistered { get; set; }
    /// <summary>VAT rate in percent. Null = <c>PricingSettings:VatRate</c>.</summary>
    public decimal? VatRatePercent { get; set; }
}

/// <summary>Thresholds of the admin lists and counters. Change in configuration, not in code.</summary>
public class AdminReportSettings
{
    public const string SectionName = "AdminReports";

    /// <summary>A published RFQ with no quote after this many hours is listed for the admin.</summary>
    public int NoQuoteHours { get; set; } = 24;

    /// <summary>"New RFQs" on the dashboard counts RFQs submitted in the last N days.</summary>
    public int NewRfqsWindowDays { get; set; } = 7;
}
