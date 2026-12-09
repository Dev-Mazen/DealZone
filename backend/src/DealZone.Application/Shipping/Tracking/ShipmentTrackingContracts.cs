using DealZone.Domain.Shipping;

namespace DealZone.Application.Shipping.Tracking;

/// <summary>What a partner told us about one shipment event, already parsed (still in the partner's own codes).</summary>
public sealed record ProviderEventData(
    string ExternalTrackingNumber,
    string RawStatus,
    string? ExternalEventId,
    DateTimeOffset? OccurredAtUtc,
    string? Note = null,
    double? Lat = null,
    double? Lng = null);

public sealed record ProviderShipmentRequest(Guid ShipmentId, string ShipmentNumber, Guid DealId);

public sealed record ProviderShipmentResult(string ExternalTrackingNumber);

public sealed record ProviderStatusResult(string RawStatus, DateTimeOffset? OccurredAtUtc, string? Note = null);

/// <summary>
/// One shipping partner (or the built-in manual one). Everything partner-specific stays behind this
/// interface; the rest of the site only sees <see cref="ShipmentTrackingStatus"/>.
/// </summary>
public interface IShipmentTrackingProvider
{
    /// <summary>"manual", "bosta", "trella", ... Lower-case, matches the webhook route.</summary>
    string Code { get; }

    Task<ProviderShipmentResult> CreateShipmentAsync(ProviderShipmentRequest request, CancellationToken cancellationToken = default);

    Task<ProviderStatusResult> GetStatusAsync(string externalTrackingNumber, CancellationToken cancellationToken = default);

    /// <summary>Partner status code → DealZone status. Null when the code is unknown (the event is kept, the status is not changed).</summary>
    ShipmentTrackingStatus? MapStatus(string rawStatus);

    /// <summary>Checks the webhook signature over the raw body. Headers are passed with case-insensitive names.</summary>
    bool VerifyWebhook(IReadOnlyDictionary<string, string> headers, byte[] body);

    /// <summary>Reads a verified webhook body into events (partner field names live only here).</summary>
    IReadOnlyList<ProviderEventData> ParseWebhook(byte[] body);
}

/// <summary>Looks providers up by code; a provider is usable only when its flag is ON.</summary>
public interface IShipmentProviderRegistry
{
    /// <summary>Null when the code is unknown or its feature flag is OFF.</summary>
    IShipmentTrackingProvider? Find(string providerCode);

    IReadOnlyList<IShipmentTrackingProvider> Enabled();
}
