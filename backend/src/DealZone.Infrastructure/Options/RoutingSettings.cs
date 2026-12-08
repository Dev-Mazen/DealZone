namespace DealZone.Infrastructure.Options;

/// <summary>
/// RFQ routing: which verified suppliers are notified when an open RFQ is published.
/// Everything here is configuration, so sectors and limits change without code.
/// </summary>
public class RoutingSettings
{
    public const string SectionName = "Routing";

    /// <summary>Maximum number of suppliers notified for one RFQ.</summary>
    public int MaxSuppliersPerRfq { get; set; } = 50;

    /// <summary>
    /// Root category code (sector) mapped to keywords that identify a supplier's free-text
    /// <c>Company.IndustrySector</c> as belonging to that sector (case-insensitive "contains").
    /// </summary>
    public Dictionary<string, string[]> SectorKeywords { get; set; } = new(StringComparer.OrdinalIgnoreCase);
}
