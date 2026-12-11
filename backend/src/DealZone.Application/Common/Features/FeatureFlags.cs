namespace DealZone.Application.Common.Features;

/// <summary>
/// Names of the feature flags read from configuration section <c>Features</c>
/// (for example <c>Features:DirectPurchase</c> or env var <c>Features__DirectPurchase</c>).
/// </summary>
public static class FeatureFlagNames
{
    public const string SectionName = "Features";

    /// <summary>Marketplace product listings (browse, supplier products).</summary>
    public const string ProductCatalog = "ProductCatalog";

    /// <summary>Direct purchase of a listed product. Requires <see cref="ProductCatalog"/>.</summary>
    public const string DirectPurchase = "DirectPurchase";

    /// <summary>Structured price negotiation on a listed product. Requires <see cref="ProductCatalog"/>.</summary>
    public const string ProductNegotiation = "ProductNegotiation";

    /// <summary>Show supplier industry sectors that are outside DealZone's 3 sectors.</summary>
    public const string OffScopeSupplierSectors = "OffScopeSupplierSectors";

    /// <summary>DealZone commission (and VAT on it in the PO). OFF until the company is registered.</summary>
    public const string Commission = "Commission";

    /// <summary>E-mail copies of in-site notifications. OFF unless explicitly on and an SMTP host (or the development file sink) exists.</summary>
    public const string EmailNotifications = "EmailNotifications";

    /// <summary>
    /// Admin "Shipping partners" page and its provider endpoints (the old integrated-shipping idea). OFF: integrated
    /// shipping is later, and tracking lives on the order. The tables and their data stay.
    /// </summary>
    public const string AdminShippingPartners = "AdminShippingPartners";

    /// <summary>Public privacy policy and terms pages (/privacy, /terms) and their links. OFF until the texts are approved.</summary>
    public const string LegalPages = "LegalPages";

    public static readonly IReadOnlyList<string> All =
    [
        ProductCatalog,
        DirectPurchase,
        ProductNegotiation,
        OffScopeSupplierSectors,
        Commission,
        EmailNotifications,
        AdminShippingPartners,
        LegalPages,
    ];

    /// <summary>A flag is only ON when every flag it depends on is also ON.</summary>
    public static readonly IReadOnlyDictionary<string, string[]> Dependencies =
        new Dictionary<string, string[]>(StringComparer.OrdinalIgnoreCase)
        {
            [DirectPurchase] = [ProductCatalog],
            [ProductNegotiation] = [ProductCatalog],
        };
}

/// <summary>
/// Pure evaluation rules for feature flags, independent of where the raw values come from.
/// </summary>
public static class FeatureFlagEvaluator
{
    /// <summary>
    /// Returns true only if the raw value parses as <c>true</c> and all dependencies are ON.
    /// A missing, empty or unparsable value counts as OFF.
    /// </summary>
    public static bool IsEnabled(string name, Func<string, string?> readRawValue)
        => IsEnabled(name, readRawValue, depth: 0);

    private static bool IsEnabled(string name, Func<string, string?> readRawValue, int depth)
    {
        if (string.IsNullOrWhiteSpace(name) || depth > 8)
        {
            return false;
        }

        if (!bool.TryParse(readRawValue(name)?.Trim(), out var enabled) || !enabled)
        {
            return false;
        }

        if (FeatureFlagNames.Dependencies.TryGetValue(name, out var requires))
        {
            foreach (var dependency in requires)
            {
                if (!IsEnabled(dependency, readRawValue, depth + 1))
                {
                    return false;
                }
            }
        }

        return true;
    }
}
