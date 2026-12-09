namespace DealZone.Infrastructure.Options;

/// <summary>
/// Shipment tracking settings. Nothing partner-specific is hard-coded: providers are switched on
/// in configuration (<c>Shipping:Providers:{code}:Enabled</c>), and their keys live there only.
/// </summary>
public class ShippingSettings
{
    public const string SectionName = "Shipping";

    /// <summary>Hosts accepted for the optional live-location link (the host itself or any sub-domain). https only.</summary>
    public string[] LiveLinkAllowedHosts { get; set; } = [];

    /// <summary>Minutes after the ETA before the admin is alerted about a shipment with no update.</summary>
    public int EtaAlertGraceMinutes { get; set; }

    /// <summary>Per-provider settings keyed by lower-case provider code.</summary>
    public Dictionary<string, ShippingProviderSettings> Providers { get; set; } = new(StringComparer.OrdinalIgnoreCase);
}

public class ShippingProviderSettings
{
    /// <summary>OFF by default. A provider is usable only when this is true.</summary>
    public bool Enabled { get; set; }

    /// <summary>Webhook signing secret and API key: user-secrets / environment only, never in the repo.</summary>
    public string? WebhookSecret { get; set; }
    public string? ApiKey { get; set; }
}
