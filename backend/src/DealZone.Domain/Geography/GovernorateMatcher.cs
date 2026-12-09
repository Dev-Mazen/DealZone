using System.Text;

namespace DealZone.Domain.Geography;

/// <summary>Matches free text (Arabic/English, old spellings) to a governorate. Same rules as the migration mapping.</summary>
public static class GovernorateMatcher
{
    public static string Normalize(string? value)
    {
        if (string.IsNullOrWhiteSpace(value)) return string.Empty;
        var sb = new StringBuilder(value.Length);
        foreach (var ch in value.Trim().ToLowerInvariant())
        {
            var c = ch switch { 'أ' or 'إ' or 'آ' => 'ا', 'ة' => 'ه', 'ى' => 'ي', _ => ch };
            if (c is ' ' or '-' or '_' or '\'' or '.' || (c >= 'ً' && c <= 'ٟ')) continue; // spaces, dashes, tashkeel
            sb.Append(c);
        }
        return sb.ToString();
    }

    public static IEnumerable<string> NamesOf(Governorate g)
    {
        yield return g.Code;
        yield return g.NameEn;
        yield return g.NameAr;
        if (!string.IsNullOrWhiteSpace(g.Aliases))
            foreach (var a in g.Aliases.Split('|', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries))
                yield return a;
    }

    public static Governorate? Match(IEnumerable<Governorate> all, string? value)
    {
        var key = Normalize(value);
        if (key.Length == 0) return null;
        return all.FirstOrDefault(g => NamesOf(g).Any(n => Normalize(n) == key));
    }
}
