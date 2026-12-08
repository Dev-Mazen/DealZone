namespace DealZone.Application.Companies.DTOs;

/// <summary>
/// One entry of the configurable supplier "industry sector" list
/// (configuration section <c>SupplierDirectory:IndustrySectors</c>).
/// </summary>
public class IndustrySectorOption
{
    /// <summary>Value stored on the company and used by the directory filter.</summary>
    public string Value { get; set; } = string.Empty;
    public string NameAr { get; set; } = string.Empty;
    public string NameEn { get; set; } = string.Empty;

    /// <summary>
    /// True for DealZone's own sectors. Off-scope entries are only shown when the
    /// <c>OffScopeSupplierSectors</c> feature flag is ON.
    /// </summary>
    public bool InScope { get; set; }
}

public record IndustrySectorResponse(string Value, string NameAr, string NameEn);

public static class IndustrySectorFilter
{
    public static IReadOnlyList<IndustrySectorResponse> Visible(
        IEnumerable<IndustrySectorOption> options,
        bool showOffScope)
        => options
            .Where(o => !string.IsNullOrWhiteSpace(o.Value) && (o.InScope || showOffScope))
            .Select(o => new IndustrySectorResponse(o.Value.Trim(), o.NameAr, o.NameEn))
            .ToList();
}
