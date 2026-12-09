using DealZone.Domain.Common;

namespace DealZone.Domain.Shipping;

/// <summary>One row of a shipment's timeline, whatever the source (supplier, admin or partner).</summary>
public class ShipmentEvent : BaseEntity
{
    public Guid ShipmentId { get; set; }
    public Shipment Shipment { get; set; } = null!;

    public ShipmentTrackingStatus Status { get; set; }
    public DateTimeOffset Timestamp { get; set; }
    public string? Note { get; set; }

    /// <summary>Storage key of the optional goods photo (never a public URL).</summary>
    public string? PhotoUrl { get; set; }
    public string? PhotoContentType { get; set; }

    public double? Lat { get; set; }
    public double? Lng { get; set; }

    public ShipmentEventOrigin Origin { get; set; }
    public Guid? ActorUserId { get; set; }

    /// <summary>The partner's raw payload, kept for audit only. Never shown in the UI.</summary>
    public string? RawPayload { get; set; }

    /// <summary>Partner event id (or payload hash). With <see cref="ShipmentId"/> it makes webhooks idempotent.</summary>
    public string? ExternalEventId { get; set; }
}
