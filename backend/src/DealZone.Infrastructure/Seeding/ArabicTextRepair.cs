namespace DealZone.Infrastructure.Seeding;

/// <summary>
/// Detects Arabic text that was stored after UTF-8 bytes were read as Windows-1252
/// (e.g. "Ø§Ù„..."): Latin-1 letters such as Ø/Ù and no real Arabic letters.
/// </summary>
public static class ArabicTextRepair
{
    public static bool IsMojibake(string? text)
    {
        if (string.IsNullOrEmpty(text)) return false;
        var hasArabic = false;
        var hasLatin1Lead = false;
        foreach (var ch in text)
        {
            if (ch is >= '؀' and <= 'ۿ') hasArabic = true;
            else if (ch is 'Ø' or 'Ù' or 'Ú' or 'Û') hasLatin1Lead = true;
        }
        return hasLatin1Lead && !hasArabic;
    }
}
