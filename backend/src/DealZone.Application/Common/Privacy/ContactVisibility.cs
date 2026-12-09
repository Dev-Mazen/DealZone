using DealZone.Domain.Deals;

namespace DealZone.Application.Common.Privacy;

/// <summary>
/// Single rule for when a buyer's contact data (delivery address, phone, email, exact location)
/// may be returned to the other party. Before both parties confirm the deal, a supplier only sees
/// the buyer's company name and governorate/city. Enforced in API responses, not only in the UI.
/// </summary>
public static class ContactVisibility
{
    /// <summary>True once both parties confirmed the purchase order and the order is still in force
    /// (not cancelled; a dispute keeps visibility if it was raised after confirmation).</summary>
    public static bool IsDealConfirmed(Deal? deal) => deal is not null && deal.IsPurchaseOrderConfirmed && deal.Status switch
    {
        OrderStatus.Disputed => deal.PreviousStatus is { } prev && OrderStatusTransitions.IsActiveAfterConfirmation(prev),
        var s => OrderStatusTransitions.IsActiveAfterConfirmation(s),
    };

    /// <summary>
    /// The buyer itself and platform admins always see the data; anyone else (the supplier)
    /// only after the deal is confirmed.
    /// </summary>
    public static bool CanSeeBuyerContact(Guid? viewerCompanyId, Guid buyerCompanyId, bool viewerIsSystemAdmin, Deal? deal) =>
        CanSeeCompanyContact(viewerCompanyId, buyerCompanyId, viewerIsSystemAdmin, deal);

    /// <summary>
    /// The same rule in both directions (buyer ↔ supplier): a company always sees its own contact data,
    /// admins see everything, and the other party sees it only after both confirmed the purchase order.
    /// </summary>
    public static bool CanSeeCompanyContact(Guid? viewerCompanyId, Guid ownerCompanyId, bool viewerIsSystemAdmin, Deal? deal) =>
        viewerIsSystemAdmin
        || (viewerCompanyId.HasValue && viewerCompanyId.Value == ownerCompanyId)
        || IsDealConfirmed(deal);
}
