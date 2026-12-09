using DealZone.Application.Shipping.Tracking;
using DealZone.Domain.Shipping;
using DealZone.Infrastructure.Options;
using Microsoft.Extensions.Options;

namespace DealZone.Infrastructure.Shipping;

/// <summary>The built-in provider: no partner, the supplier updates the status by hand.</summary>
public sealed class ManualProvider : IShipmentTrackingProvider
{
    public const string ProviderCode = "manual";
    public string Code => ProviderCode;

    public Task<ProviderShipmentResult> CreateShipmentAsync(ProviderShipmentRequest request, CancellationToken cancellationToken = default) =>
        Task.FromResult(new ProviderShipmentResult(request.ShipmentNumber));

    public Task<ProviderStatusResult> GetStatusAsync(string externalTrackingNumber, CancellationToken cancellationToken = default) =>
        throw new NotSupportedException("Manual shipments have no remote status.");

    /// <summary>Manual statuses are already DealZone's own names.</summary>
    public ShipmentTrackingStatus? MapStatus(string rawStatus) =>
        Enum.TryParse<ShipmentTrackingStatus>(rawStatus, true, out var s) && Enum.IsDefined(s) && s != ShipmentTrackingStatus.Legacy && !int.TryParse(rawStatus, out _)
            ? s : null;

    public bool VerifyWebhook(IReadOnlyDictionary<string, string> headers, byte[] body) => false;

    public IReadOnlyList<ProviderEventData> ParseWebhook(byte[] body) =>
        throw new NotSupportedException("Manual shipments have no webhook.");
}

/// <summary>
/// Base for partner stubs. Real field names and status codes are written once the partner's API docs
/// and test keys exist; until then everything fails closed (signature never verifies, no status maps).
/// </summary>
public abstract class PartnerProviderStub : IShipmentTrackingProvider
{
    public abstract string Code { get; }

    public Task<ProviderShipmentResult> CreateShipmentAsync(ProviderShipmentRequest request, CancellationToken cancellationToken = default) =>
        throw new NotSupportedException($"The '{Code}' provider is not implemented yet.");

    public Task<ProviderStatusResult> GetStatusAsync(string externalTrackingNumber, CancellationToken cancellationToken = default) =>
        throw new NotSupportedException($"The '{Code}' provider is not implemented yet.");

    public ShipmentTrackingStatus? MapStatus(string rawStatus) => null;

    public bool VerifyWebhook(IReadOnlyDictionary<string, string> headers, byte[] body) => false;

    public IReadOnlyList<ProviderEventData> ParseWebhook(byte[] body) =>
        throw new NotSupportedException($"The '{Code}' provider is not implemented yet.");
}

public sealed class BostaProvider : PartnerProviderStub
{
    public override string Code => "bosta";
}

public sealed class TrellaProvider : PartnerProviderStub
{
    public override string Code => "trella";
}

/// <summary>"manual" is always available; every other provider needs <c>Shipping:Providers:{code}:Enabled = true</c>.</summary>
public sealed class ShipmentProviderRegistry : IShipmentProviderRegistry
{
    private readonly IReadOnlyDictionary<string, IShipmentTrackingProvider> _providers;
    private readonly IOptionsMonitor<ShippingSettings> _settings;

    public ShipmentProviderRegistry(IEnumerable<IShipmentTrackingProvider> providers, IOptionsMonitor<ShippingSettings> settings)
    {
        _providers = providers.ToDictionary(p => p.Code, StringComparer.OrdinalIgnoreCase);
        _settings = settings;
    }

    public IShipmentTrackingProvider? Find(string providerCode)
    {
        if (string.IsNullOrWhiteSpace(providerCode) || !_providers.TryGetValue(providerCode.Trim(), out var provider))
            return null;
        return IsEnabled(provider) ? provider : null;
    }

    public IReadOnlyList<IShipmentTrackingProvider> Enabled() => _providers.Values.Where(IsEnabled).ToList();

    private bool IsEnabled(IShipmentTrackingProvider provider) =>
        provider.Code == ManualProvider.ProviderCode
        || (_settings.CurrentValue.Providers.TryGetValue(provider.Code, out var s) && s.Enabled);
}
