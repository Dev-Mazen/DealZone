using DealZone.Domain.Common;

namespace DealZone.Domain.Deals;

public enum PurchaseOrderStatus
{
    Active = 1,
    Cancelled = 2
}

/// <summary>
/// The numbered purchase order (DZ-0001, DZ-0002, …) of a deal. Its terms are a snapshot taken when it was
/// issued and are never edited. A change means: cancel this one and issue a new one with a new number.
/// Both parties confirming it ("I confirm the purchase order") is the official record.
/// </summary>
public class PurchaseOrder : BaseEntity
{
    public Guid DealId { get; set; }
    public Deal? Deal { get; set; }

    /// <summary>Display number, e.g. DZ-0001. Unique.</summary>
    public string Number { get; set; } = string.Empty;

    /// <summary>Sequence value from the document counter. Unique.</summary>
    public long Sequence { get; set; }

    public PurchaseOrderStatus Status { get; set; } = PurchaseOrderStatus.Active;

    public DateTimeOffset IssuedAtUtc { get; set; }
    public Guid? IssuedByUserId { get; set; }

    /// <summary>Set when both parties confirmed this PO.</summary>
    public DateTimeOffset? ConfirmedAtUtc { get; set; }

    public DateTimeOffset? CancelledAtUtc { get; set; }
    public Guid? CancelledByUserId { get; set; }
    public string? CancellationReason { get; set; }
    public Guid? ReplacedByPurchaseOrderId { get; set; }

    /// <summary>Immutable JSON snapshot of the parties, lines, delivery and payment terms.</summary>
    public string SnapshotJson { get; set; } = string.Empty;
}

/// <summary>
/// A named, concurrency-safe counter for sequential document numbers. Updated with an optimistic
/// concurrency check on <see cref="Value"/>, in the same save (transaction) as the document that uses it.
/// </summary>
public class DocumentCounter
{
    public string Name { get; set; } = string.Empty;
    public long Value { get; set; }
}
