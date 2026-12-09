namespace DealZone.Domain.Shipping;

public enum ShippingArrangement
{
    SupplierArranged = 1,
    DealZoneArranged = 2
}

public enum ShipmentStatus
{
    Pending = 0,
    Draft = 0,
    Assigned = 1,
    ReadyForPickup = 1,
    PickedUp = 2,
    InTransit = 3,
    OutForDelivery = 4,
    Delivered = 5,
    Failed = 6,
    DeliveryFailed = 6,
    Cancelled = 7
}

/// <summary>Where a shipment's tracking comes from.</summary>
public enum ShipmentSource
{
    /// <summary>The supplier (or admin) changes the status by hand. Default.</summary>
    Manual = 0,
    /// <summary>Manual, plus a Google Maps / WhatsApp live-location link shared by the driver.</summary>
    LiveLink = 1,
    /// <summary>A shipping partner pushes (webhook) or is polled for updates.</summary>
    Partner = 2
}

/// <summary>DealZone's own tracking statuses. Partner codes are always mapped into these, never stored raw.</summary>
public enum ShipmentTrackingStatus
{
    Preparing = 0,
    OutForDelivery = 1,
    InTransit = 2,
    Delayed = 3,
    Delivered = 4,
    Failed = 5,
    Returned = 6,
    /// <summary>A pre-existing shipment whose old status had no clear counterpart (e.g. Cancelled).</summary>
    Legacy = 99
}

public enum ShipmentEventOrigin
{
    Supplier = 0,
    Admin = 1,
    Provider = 2
}

public static class ShipmentTrackingStatuses
{
    public static bool IsTerminal(ShipmentTrackingStatus s) =>
        s is ShipmentTrackingStatus.Delivered or ShipmentTrackingStatus.Returned or ShipmentTrackingStatus.Legacy;

    /// <summary>Same status = a plain update (ETA, driver, note) and is allowed unless terminal.</summary>
    public static bool CanTransition(ShipmentTrackingStatus from, ShipmentTrackingStatus to)
    {
        if (IsTerminal(from)) return false;
        if (from == to) return true;
        return (from, to) switch
        {
            (ShipmentTrackingStatus.Preparing, ShipmentTrackingStatus.OutForDelivery) => true,
            (ShipmentTrackingStatus.Preparing, ShipmentTrackingStatus.InTransit) => true,
            (ShipmentTrackingStatus.Preparing, ShipmentTrackingStatus.Delayed) => true,
            (ShipmentTrackingStatus.Preparing, ShipmentTrackingStatus.Failed) => true,
            (ShipmentTrackingStatus.OutForDelivery, ShipmentTrackingStatus.InTransit) => true,
            (ShipmentTrackingStatus.OutForDelivery, ShipmentTrackingStatus.Delayed) => true,
            (ShipmentTrackingStatus.OutForDelivery, ShipmentTrackingStatus.Delivered) => true,
            (ShipmentTrackingStatus.OutForDelivery, ShipmentTrackingStatus.Failed) => true,
            (ShipmentTrackingStatus.InTransit, ShipmentTrackingStatus.OutForDelivery) => true,
            (ShipmentTrackingStatus.InTransit, ShipmentTrackingStatus.Delayed) => true,
            (ShipmentTrackingStatus.InTransit, ShipmentTrackingStatus.Delivered) => true,
            (ShipmentTrackingStatus.InTransit, ShipmentTrackingStatus.Failed) => true,
            (ShipmentTrackingStatus.Delayed, ShipmentTrackingStatus.OutForDelivery) => true,
            (ShipmentTrackingStatus.Delayed, ShipmentTrackingStatus.InTransit) => true,
            (ShipmentTrackingStatus.Delayed, ShipmentTrackingStatus.Delivered) => true,
            (ShipmentTrackingStatus.Delayed, ShipmentTrackingStatus.Failed) => true,
            (ShipmentTrackingStatus.Failed, ShipmentTrackingStatus.Preparing) => true,
            (ShipmentTrackingStatus.Failed, ShipmentTrackingStatus.OutForDelivery) => true,
            (ShipmentTrackingStatus.Failed, ShipmentTrackingStatus.InTransit) => true,
            (ShipmentTrackingStatus.Failed, ShipmentTrackingStatus.Returned) => true,
            _ => false
        };
    }

    /// <summary>Old (pre-item-16) status → normalized. Anything without a clear counterpart is Legacy.</summary>
    public static ShipmentTrackingStatus FromLegacy(ShipmentStatus old) => old switch
    {
        ShipmentStatus.Pending or ShipmentStatus.Assigned => ShipmentTrackingStatus.Preparing,
        ShipmentStatus.PickedUp or ShipmentStatus.InTransit => ShipmentTrackingStatus.InTransit,
        ShipmentStatus.OutForDelivery => ShipmentTrackingStatus.OutForDelivery,
        ShipmentStatus.Delivered => ShipmentTrackingStatus.Delivered,
        ShipmentStatus.Failed => ShipmentTrackingStatus.Failed,
        _ => ShipmentTrackingStatus.Legacy,
    };

    /// <summary>Keeps the old column (still read by old screens) in step with the normalized one.</summary>
    public static ShipmentStatus ToLegacy(ShipmentTrackingStatus s) => s switch
    {
        ShipmentTrackingStatus.Preparing => ShipmentStatus.Pending,
        ShipmentTrackingStatus.OutForDelivery => ShipmentStatus.OutForDelivery,
        ShipmentTrackingStatus.InTransit or ShipmentTrackingStatus.Delayed => ShipmentStatus.InTransit,
        ShipmentTrackingStatus.Delivered => ShipmentStatus.Delivered,
        ShipmentTrackingStatus.Failed or ShipmentTrackingStatus.Returned => ShipmentStatus.Failed,
        _ => ShipmentStatus.Cancelled,
    };
}
