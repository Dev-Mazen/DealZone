using DealZone.Domain.Common;

namespace DealZone.Domain.Deals;

/// <summary>One row per status change (or purchase-order event) of a deal: who, when, from, to.</summary>
public class OrderStatusHistory : BaseEntity
{
    public Guid DealId { get; set; }
    public Deal? Deal { get; set; }

    public OrderStatus? FromStatus { get; set; }
    public OrderStatus ToStatus { get; set; }

    public OrderActor Actor { get; set; }
    public Guid? ChangedByUserId { get; set; }

    /// <summary>Short machine-readable event (e.g. "po.confirmedByBuyer", "migrated:2"); not shown as free text.</summary>
    public string? Note { get; set; }

    public DateTimeOffset ChangedAtUtc { get; set; }
}
