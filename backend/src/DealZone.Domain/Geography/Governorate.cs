namespace DealZone.Domain.Geography;

/// <summary>
/// A governorate (first-level area) as data, so other countries can be added without code.
/// <see cref="Code"/> is stable (e.g. "cairo") and is what new columns reference. Old free-text
/// columns are kept as they are and mapped to the code.
/// </summary>
public class Governorate
{
    public string Code { get; set; } = string.Empty;
    public string NameAr { get; set; } = string.Empty;
    public string NameEn { get; set; } = string.Empty;
    /// <summary>ISO 3166-1 alpha-2, "EG" by default.</summary>
    public string CountryCode { get; set; } = "EG";
    public bool IsActive { get; set; } = true;
    public int SortOrder { get; set; }
    /// <summary>Older spellings found in existing data, separated by "|", used only to map old values.</summary>
    public string? Aliases { get; set; }
}
