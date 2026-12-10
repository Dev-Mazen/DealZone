using DealZone.Domain.Common;
using DealZone.Domain.Companies;
using DealZone.Domain.Offers;
using DealZone.Domain.Purchasing;
using DealZone.Domain.Rfqs;

namespace DealZone.Domain.Deals;

public class Deal : AuditableEntity, IConcurrencyToken
{
    public string DealNumber { get; set; } = string.Empty;

    public DealSource Source { get; set; } = DealSource.Rfq;

    // RFQ Source
    public Guid? RfqId { get; set; }
    public Rfq? Rfq { get; set; }

    public Guid? OfferId { get; set; }
    public Offer? Offer { get; set; }

    public int? OfferRevisionNumber { get; set; }

    // Direct Catalog Purchase Source
    public Guid? DirectPurchaseId { get; set; }
    public DirectPurchase? DirectPurchase { get; set; }

    // Product Price Negotiation Source
    public Guid? ProductNegotiationId { get; set; }
    public ProductNegotiation? ProductNegotiation { get; set; }

    public Guid BuyerCompanyId { get; set; }
    public Company? BuyerCompany { get; set; }

    public Guid SupplierCompanyId { get; set; }
    public Company? SupplierCompany { get; set; }

    /// <summary>Order total the buyer pays the supplier (items + delivery cost from the chosen quote).</summary>
    public decimal AgreedPrice { get; set; }
    /// <summary>Deposit % from the chosen quote (item 13); null = the global Payments:DepositPercent.</summary>
    public decimal? DepositPercent { get; set; }
    /// <summary>Balance timing from the chosen quote: null or 0 = on delivery, N = N days after delivery.</summary>
    public int? BalanceDueDays { get; set; }
    public string Currency { get; set; } = "EGP";

    public OrderStatus Status { get; set; } = OrderStatus.Confirmed;
    public OrderStatus? PreviousStatus { get; set; } // Preserved during disputes

    /// <summary>Original numeric status before the unified OrderStatus migration (null for new deals).</summary>
    public int? LegacyStatusCode { get; set; }

    public ICollection<OrderStatusHistory> StatusHistory { get; set; } = [];

    // Payment receipts uploaded by the buyer (information only; the platform never holds money)
    public ICollection<PaymentReceipt> Receipts { get; set; } = [];

    // Numbered purchase orders (one Active at a time; cancelled ones are kept)
    public ICollection<PurchaseOrder> PurchaseOrders { get; set; } = [];

    /// <summary>Both parties confirmed the purchase order; deposit upload and contact details open after this.</summary>
    public bool IsPurchaseOrderConfirmed => ConfirmedByBuyerAtUtc.HasValue && ConfirmedBySupplierAtUtc.HasValue;

    // Confirmations
    public DateTimeOffset? ConfirmedByBuyerAtUtc { get; set; }
    public Guid? ConfirmedByBuyerUserId { get; set; }
    public DateTimeOffset? ConfirmedBySupplierAtUtc { get; set; }
    public Guid? ConfirmedBySupplierUserId { get; set; }
    public DateTimeOffset? ConfirmedAtUtc { get; set; }

    // Execution
    public DateTimeOffset? StartedAtUtc { get; set; }
    public Guid? StartedByUserId { get; set; }

    // Completion
    public DateTimeOffset? CompletedAtUtc { get; set; }
    public Guid? CompletedByUserId { get; set; }

    // Cancellation
    public DateTimeOffset? CancelledAtUtc { get; set; }
    public Guid? CancelledByUserId { get; set; }
    public Guid? CancelledByCompanyId { get; set; }
    public string? CancellationReason { get; set; }

    // Controlled cancellation request (when Confirmed or InProgress)
    public Guid? CancellationRequestedByCompanyId { get; set; }
    public Guid? CancellationRequestedByUserId { get; set; }
    public DateTimeOffset? CancellationRequestedAtUtc { get; set; }
    public string? CancellationRequestReason { get; set; }

    // Frozen commercial terms snapshot
    public string? DeliveryTerms { get; set; }
    public DateTimeOffset? EstimatedDeliveryDateUtc { get; set; }
    public string CommercialTermsSnapshotJson { get; set; } = string.Empty;

    // IConcurrencyToken
    public byte[] RowVersion { get; set; } = [];

    // Disputes
    public ICollection<DealDispute> Disputes { get; set; } = [];

    /// <summary>Records the creation of the order (no previous status).</summary>
    /// <summary>Logs creation. Direct orders start at <see cref="OrderStatus.AwaitingQuotes"/> (awaiting the supplier's confirmation).</summary>
    public void RecordCreated(Guid? userId, DateTimeOffset now, OrderActor actor = OrderActor.Buyer, OrderStatus initial = OrderStatus.Confirmed)
    {
        Status = initial;
        StatusHistory.Add(new OrderStatusHistory
        {
            DealId = Id, FromStatus = null, ToStatus = initial,
            Actor = actor, ChangedByUserId = userId, ChangedAtUtc = now, Note = "order.created"
        });
    }

    /// <summary>Moves to <paramref name="to"/> if the transition table allows it for <paramref name="actor"/>; throws 409 otherwise.</summary>
    public void TransitionTo(OrderStatus to, OrderActor actor, Guid? userId, DateTimeOffset now, string? note = null)
    {
        OrderStatusTransitions.Ensure(Status, to, actor);
        var from = Status;
        if (to == OrderStatus.Disputed) PreviousStatus = from;
        else if (from == OrderStatus.Disputed) PreviousStatus = null;
        Status = to;
        StatusHistory.Add(new OrderStatusHistory
        {
            DealId = Id, FromStatus = from, ToStatus = to,
            Actor = actor, ChangedByUserId = userId, ChangedAtUtc = now, Note = note
        });
    }

    /// <summary>Logs a purchase-order event that does not change the status (e.g. one party confirmed).</summary>
    public void RecordEvent(string note, OrderActor actor, Guid? userId, DateTimeOffset now) =>
        StatusHistory.Add(new OrderStatusHistory
        {
            DealId = Id, FromStatus = Status, ToStatus = Status,
            Actor = actor, ChangedByUserId = userId, ChangedAtUtc = now, Note = note
        });
}
