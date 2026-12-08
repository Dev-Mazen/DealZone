using System.Text;
using System.Text.RegularExpressions;

namespace DealZone.Application.Common.Validation;

/// <summary>
/// Egyptian mobile numbers. Accepted input: 01XXXXXXXXX, +201XXXXXXXXX or 00201XXXXXXXXX
/// (the 3rd digit is the operator: 0, 1, 2 or 5). Spaces, dashes and Arabic-Indic digits are tolerated.
/// Stored in one form: +201XXXXXXXXX. Format check only; the number is NOT verified (no OTP yet).
/// </summary>
public static partial class EgyptianMobile
{
    [GeneratedRegex(@"^(?:\+20|0020|0)(1[0125]\d{8})$")]
    private static partial Regex Pattern();

    /// <summary>Returns +201XXXXXXXXX, or null when the input is empty or not a valid Egyptian mobile.</summary>
    public static string? Normalize(string? raw)
    {
        if (string.IsNullOrWhiteSpace(raw)) return null;

        var sb = new StringBuilder(raw.Length);
        foreach (var ch in raw.Trim())
        {
            if (ch is ' ' or '-' or '(' or ')' or ' ') continue;
            if (ch is >= '٠' and <= '٩') sb.Append((char)('0' + (ch - '٠')));       // Arabic-Indic
            else if (ch is >= '۰' and <= '۹') sb.Append((char)('0' + (ch - '۰')));  // Extended (Persian)
            else sb.Append(ch);
        }

        var match = Pattern().Match(sb.ToString());
        return match.Success ? "+20" + match.Groups[1].Value : null;
    }

    public static bool IsValid(string? raw) => Normalize(raw) is not null;

    public const string InvalidMessage = "Mobile number must be a valid Egyptian mobile number (01XXXXXXXXX or +201XXXXXXXXX).";
    public const string RequiredMessage = "Mobile number is required.";
}
