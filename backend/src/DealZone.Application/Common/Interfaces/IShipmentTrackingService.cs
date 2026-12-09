using DealZone.Application.Shipping.Tracking;
using DealZone.Domain.Shipping;

namespace DealZone.Application.Common.Interfaces;

public record ShipmentTimelineItem(
    Guid Id,
    string Status,
    DateTimeOffset Timestamp,
    string? Note,
    bool HasPhoto,
    string Origin,
    double? Lat,
    double? Lng);

/// <summary>One shipment as the two parties see it. The UI never learns which provider is behind it.</summary>
public record ShipmentTrackingResponse(
    Guid Id,
    Guid DealId,
    string DealNumber,
    string ShipmentNumber,
    string Status,
    string Source,
    DateTimeOffset? Eta,
    DateTimeOffset? LastUpdateAt,
    /// <summary>Null unless the viewer may see driver details (the two parties of a confirmed deal, or an admin).</summary>
    string? DriverName,
    string? DriverPhone,
    string? VehiclePlate,
    string? LiveLocationUrl,
    bool DriverDetailsVisible,
    bool CanUpdate,
    bool CanConfirmReceipt,
    IReadOnlyList<ShipmentTimelineItem> Timeline,
    /// <summary>Statuses the caller may set next (empty unless <c>CanUpdate</c>); the UI never repeats the transition table.</summary>
    IReadOnlyList<string> NextStatuses);

public record DealShipmentTrackingResponse(
    bool CanOpen,
    bool IsSupplier,
    IReadOnlyList<ShipmentTrackingResponse> Shipments);

public record OpenShipmentRequest(string? ProviderCode = null);

public record ShipmentUpdateRequest(
    string Status,
    string? Note = null,
    DateTimeOffset? Eta = null,
    string? DriverName = null,
    string? DriverPhone = null,
    string? VehiclePlate = null,
    string? LiveLocationUrl = null);

public record ShipmentPhotoResult(Stream Content, string ContentType, string FileName);

public record WebhookResult(int Received, int Applied, int Duplicates);

public interface IShipmentTrackingService
{
    Task<DealShipmentTrackingResponse> GetForDealAsync(Guid dealId, CancellationToken cancellationToken = default);

    /// <summary>Supplier (or admin) opens a shipment. Only when the deal is DepositPaid.</summary>
    Task<ShipmentTrackingResponse> OpenAsync(Guid dealId, OpenShipmentRequest request, CancellationToken cancellationToken = default);

    /// <summary>Supplier one-tap status change (or admin). The photo is optional and only used with OutForDelivery.</summary>
    Task<ShipmentTrackingResponse> UpdateAsync(
        Guid shipmentId,
        ShipmentUpdateRequest request,
        Stream? photo,
        string? photoFileName,
        long photoLength,
        CancellationToken cancellationToken = default);

    Task<ShipmentPhotoResult> GetPhotoAsync(Guid shipmentId, Guid eventId, CancellationToken cancellationToken = default);

    /// <summary>Provider webhook. Throws when the provider is unknown/disabled or the signature is bad.</summary>
    Task<WebhookResult> HandleWebhookAsync(
        string providerCode,
        IReadOnlyDictionary<string, string> headers,
        byte[] body,
        CancellationToken cancellationToken = default);

    /// <summary>Polling fallback for partner shipments whose webhooks never arrived. Returns events applied.</summary>
    Task<int> PollPartnerShipmentsAsync(int batchSize, CancellationToken cancellationToken = default);

    /// <summary>Alerts the admins once per shipment whose ETA passed with no update. Returns alerts sent.</summary>
    Task<int> AlertOverdueEtasAsync(int batchSize, CancellationToken cancellationToken = default);
}
