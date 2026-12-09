using System.Text.RegularExpressions;

namespace DealZone.Application.Purchasing.Validators;

/// <summary>
/// Negotiation notes are a short note on a structured counter-offer, never a chat channel:
/// at most <see cref="MaxLength"/> characters and no phone numbers, emails or links
/// (contact details stay hidden until the purchase order is confirmed).
/// </summary>
public static partial class NegotiationNote
{
    public const int MaxLength = 300;

    public const string TooLongMessage = "Notes must not exceed 300 characters.";
    public const string ContactInfoMessage = "Notes must not contain phone numbers, emails or links. Contact details are shared after both parties confirm the order.";

    // 10+ digits, allowing spaces, dashes, dots or brackets between them (Latin or Arabic-Indic digits).
    [GeneratedRegex(@"(?:\+?[0-9٠-٩۰-۹][\s\-\.()]*){10,}")]
    private static partial Regex PhonePattern();

    [GeneratedRegex(@"[A-Za-z0-9._%+\-]+\s*(?:@|\(at\)|\[at\])\s*[A-Za-z0-9.\-]+\.[A-Za-z]{2,}", RegexOptions.IgnoreCase)]
    private static partial Regex EmailPattern();

    [GeneratedRegex(@"(?:https?://|www\.|\bwa\.me\b|\bt\.me\b|\b[A-Za-z0-9\-]+\.(?:com|net|org|eg|io|me|co|info|biz|app|link|ly|site|online|store)\b)", RegexOptions.IgnoreCase)]
    private static partial Regex LinkPattern();

    public static bool ContainsContactInfo(string? text) =>
        !string.IsNullOrWhiteSpace(text)
        && (PhonePattern().IsMatch(text) || EmailPattern().IsMatch(text) || LinkPattern().IsMatch(text));

    /// <summary>Returns an error message, or null when the note is acceptable (empty is fine).</summary>
    public static string? Validate(string? text)
    {
        if (string.IsNullOrWhiteSpace(text)) return null;
        if (text.Trim().Length > MaxLength) return TooLongMessage;
        return ContainsContactInfo(text) ? ContactInfoMessage : null;
    }
}
