namespace DealZone.Domain.Deals;

/// <summary>
/// The single order (deal) status list. RFQ-phase values (AwaitingQuotes, QuotesReceived) are computed
/// for RFQs; a Deal row starts at <see cref="Confirmed"/>. Allowed moves live in <see cref="OrderStatusTransitions"/>.
/// Values are spaced so a migration can map old values without collisions.
/// </summary>
public enum OrderStatus
{
    AwaitingQuotes = 10,
    QuotesReceived = 20,
    /// <summary>Offer accepted / order agreed. The purchase order still needs both parties' confirmation
    /// (see <see cref="Deal.IsPurchaseOrderConfirmed"/>) before deposit upload and contact details open.</summary>
    Confirmed = 30,
    DepositPaid = 40,
    Delivered = 50,
    Completed = 60,
    Rated = 70,
    Disputed = 80,
    Cancelled = 90,
    /// <summary>Migrated from an old value with no clear counterpart (old "InProgress"). Only an admin can move it.</summary>
    Legacy = 99
}

/// <summary>Who may perform a status change.</summary>
[Flags]
public enum OrderActor
{
    None = 0,
    Buyer = 1,
    Supplier = 2,
    Admin = 4,
    System = 8
}

public enum DisputeStatus
{
    Open = 0,
    UnderReview = 1,
    Resolved = 2,
    Dismissed = 3
}

public enum DisputeCategory
{
    QualityDefect = 1,
    QuantityMismatch = 2,
    LateDelivery = 3,
    DamagedGoods = 4,
    NonDelivery = 5,
    TermsViolation = 6,
    Other = 99
}

public enum DisputeResolutionAction
{
    /// <summary>Continue the deal from the status it had before the dispute.</summary>
    ResumeDeal = 1,
    CancelDeal = 2,
    /// <summary>Move the deal back to an earlier status chosen by the admin.</summary>
    ReturnToStatus = 3
}

/// <summary>Who the admin sided with. Counted on the company profile; no automatic effect on ratings.</summary>
public enum DisputeFavor
{
    Neutral = 0,
    /// <summary>The company that opened the dispute.</summary>
    Opener = 1,
    /// <summary>The other party of the deal.</summary>
    OtherParty = 2
}

public enum DealSource
{
    Rfq = 1,
    DirectPurchase = 3,
    ProductNegotiation = 4
}
