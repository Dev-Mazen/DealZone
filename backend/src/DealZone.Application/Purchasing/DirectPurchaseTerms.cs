namespace DealZone.Application.Purchasing;

/// <summary>
/// P2 T-13: direct-purchase orders store a translation key instead of English text, so the PO page and PDF
/// show the terms in the reader's language. Rows created before this change hold the old English text.
/// </summary>
public static class DirectPurchaseTerms
{
    public const string StandardCode = "terms.directPurchase.standard";
    public const string LegacyStandardText = "Direct Purchase Standard Terms";

    public static bool IsStandard(string? value) => value is StandardCode or LegacyStandardText;
}
