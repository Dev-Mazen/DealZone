using DealZone.Domain.Common;
using DealZone.Domain.Deals;

namespace DealZone.Domain.Shipping;

public class Shipment : AuditableEntity, IConcurrencyToken
{
    public string ShipmentNumber { get; set; } = string.Empty;

    public Guid DealId { get; set; }
    public Deal Deal { get; set; } = null!;

    public ShippingArrangement Arrangement { get; set; } = ShippingArrangement.SupplierArranged;

    public Guid? ShippingProviderId { get; set; }
    public ShippingProvider? ShippingProvider { get; set; }

    public string? TrackingNumber { get; set; }
    public string? CarrierName { get; set; }
    public string PickupAddress { get; set; } = string.Empty;
    public string DeliveryAddress { get; set; } = string.Empty;

    public ShipmentStatus Status { get; set; } = ShipmentStatus.Pending;

    public DateTimeOffset? PickupDateUtc { get; set; }
    public DateTimeOffset? EstimatedDeliveryDateUtc { get; set; }
    public DateTimeOffset? ActualDeliveryDateUtc { get; set; }
    public string? Notes { get; set; }

    // --- Item 16: provider-ready tracking (all additive; the columns above stay for old data) ---
    public ShipmentSource Source { get; set; } = ShipmentSource.Manual;
    /// <summary>Null for manual shipments; "bosta", "trella", ... for partner ones.</summary>
    public string? ProviderCode { get; set; }
    public string? ExternalTrackingNumber { get; set; }
    /// <summary>DealZone's normalized status. <see cref="Status"/> is kept in step for old screens.</summary>
    public ShipmentTrackingStatus TrackingStatus { get; set; } = ShipmentTrackingStatus.Preparing;
    public DateTimeOffset? Eta { get; set; }
    public string? DriverName { get; set; }
    public string? DriverPhone { get; set; }
    public string? VehiclePlate { get; set; }
    public string? LiveLocationUrl { get; set; }
    public double? LastLat { get; set; }
    public double? LastLng { get; set; }
    public DateTimeOffset? LastUpdateAt { get; set; }
    /// <summary>Set once the admin was alerted that the ETA passed with no update.</summary>
    public DateTimeOffset? EtaAlertSentAtUtc { get; set; }

    public ICollection<ShipmentEvent> Events { get; set; } = [];

    // Serialized JSON tracking event log (legacy; new events go to ShipmentEvents)
    public string TrackingEventsJson { get; set; } = "[]";

    // IConcurrencyToken
    public byte[] RowVersion { get; set; } = [];
}
