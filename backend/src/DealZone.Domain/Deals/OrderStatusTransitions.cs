using DealZone.Domain.Exceptions;

namespace DealZone.Domain.Deals;

/// <summary>
/// The only allowed order status changes and who may make each one. Anything not listed is rejected
/// with a 409 (<see cref="ConflictException"/>, code <c>order.invalidTransition</c>).
/// </summary>
public static class OrderStatusTransitions
{
    public const string InvalidTransitionCode = "order.invalidTransition";

    private const OrderActor Parties = OrderActor.Buyer | OrderActor.Supplier;

    public static readonly IReadOnlyList<(OrderStatus From, OrderStatus To, OrderActor Actors)> Table =
    [
        // RFQ phase (computed for RFQs; documents the full journey)
        // Direct order (item 12): AwaitingQuotes = awaiting the supplier's confirmation; QuotesReceived = the supplier
        // changed the price and the buyer must accept it explicitly. Then the same PO flow as an RFQ deal.
        (OrderStatus.AwaitingQuotes, OrderStatus.QuotesReceived, OrderActor.System | OrderActor.Supplier),
        (OrderStatus.AwaitingQuotes, OrderStatus.Confirmed, OrderActor.Supplier),         // supplier confirms price, availability, quantity
        (OrderStatus.QuotesReceived, OrderStatus.Confirmed, OrderActor.Buyer),
        (OrderStatus.AwaitingQuotes, OrderStatus.Cancelled, Parties | OrderActor.Admin),  // supplier declines / buyer withdraws
        (OrderStatus.QuotesReceived, OrderStatus.Cancelled, Parties | OrderActor.Admin),  // buyer rejects the new price

        // Execution
        (OrderStatus.Confirmed, OrderStatus.DepositPaid, OrderActor.Supplier | OrderActor.System),   // supplier confirms the deposit receipt (the system does it when the plan has no deposit)
        (OrderStatus.DepositPaid, OrderStatus.Delivered, OrderActor.Buyer),      // buyer: received and matches spec
        (OrderStatus.Delivered, OrderStatus.Completed, OrderActor.Supplier),     // supplier confirms the balance receipt
        (OrderStatus.Completed, OrderStatus.Rated, OrderActor.System),           // both parties rated

        // Cancellation
        (OrderStatus.Confirmed, OrderStatus.Cancelled, Parties | OrderActor.Admin),
        (OrderStatus.DepositPaid, OrderStatus.Cancelled, Parties | OrderActor.Admin), // mutual agreement enforced by the service
        (OrderStatus.Delivered, OrderStatus.Cancelled, OrderActor.Admin),

        // Disputes: from any status after Confirmed
        (OrderStatus.Confirmed, OrderStatus.Disputed, Parties),
        (OrderStatus.DepositPaid, OrderStatus.Disputed, Parties),
        (OrderStatus.Delivered, OrderStatus.Disputed, Parties),
        (OrderStatus.Completed, OrderStatus.Disputed, Parties),
        (OrderStatus.Disputed, OrderStatus.Confirmed, OrderActor.Admin),
        (OrderStatus.Disputed, OrderStatus.DepositPaid, OrderActor.Admin),
        (OrderStatus.Disputed, OrderStatus.Delivered, OrderActor.Admin),
        (OrderStatus.Disputed, OrderStatus.Completed, OrderActor.Admin),
        (OrderStatus.Disputed, OrderStatus.Cancelled, OrderActor.Admin),

        // Legacy rows (old "InProgress"): only an admin decides where they belong
        (OrderStatus.Legacy, OrderStatus.Confirmed, OrderActor.Admin),
        (OrderStatus.Legacy, OrderStatus.DepositPaid, OrderActor.Admin),
        (OrderStatus.Legacy, OrderStatus.Delivered, OrderActor.Admin),
        (OrderStatus.Legacy, OrderStatus.Completed, OrderActor.Admin),
        (OrderStatus.Legacy, OrderStatus.Cancelled, OrderActor.Admin),
    ];

    public static bool IsAllowed(OrderStatus from, OrderStatus to, OrderActor actor) =>
        actor != OrderActor.None && Table.Any(t => t.From == from && t.To == to && (t.Actors & actor) != 0);

    public static void Ensure(OrderStatus from, OrderStatus to, OrderActor actor)
    {
        if (!IsAllowed(from, to, actor))
            throw new ConflictException($"Order status cannot move from '{from}' to '{to}' by {actor}.")
                .WithCode(InvalidTransitionCode);
    }

    /// <summary>RFQ-phase order status: AwaitingQuotes until the first active quote, then QuotesReceived. Null when not open.</summary>
    public static OrderStatus? ForRfq(bool isOpen, int activeQuotes) =>
        !isOpen ? null : activeQuotes > 0 ? OrderStatus.QuotesReceived : OrderStatus.AwaitingQuotes;

    /// <summary>Statuses in which the purchase order is in force (used for contact visibility and shipments).</summary>
    public static bool IsActiveAfterConfirmation(OrderStatus status) =>
        status is OrderStatus.Confirmed or OrderStatus.DepositPaid or OrderStatus.Delivered
            or OrderStatus.Completed or OrderStatus.Rated;
}
