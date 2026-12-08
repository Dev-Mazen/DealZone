using DealZone.Domain.Deals;

namespace DealZone.Application.Common.Privacy;

/// <summary>
/// Single rule for when a buyer's contact data (delivery address, phone, email, exact location)
/// may be returned to the other party. Before both parties confirm the deal, a supplier only sees
/// the buyer's company name and governorate/city. Enforced in API responses, not only in the UI.
/// </summary>
public static class ContactVisibility
{
    /// <summary>True once both parties confirmed the deal (and it was not cancelled).</summary>
    public static bool IsDealConfirmed(Deal? deal) => deal is not null && deal.Status switch
    {
        DealStatus.Confirmed or DealStatus.InProgress or DealStatus.Completed => true,
        DealStatus.Disputed => deal.PreviousStatus is DealStatus.Confirmed or DealStatus.InProgress or DealStatus.Completed,
        _ => false,
    };

    /// <summary>
    /// The buyer itself and platform admins always see the data; anyone else (the supplier)
    /// only after the deal is confirmed.
    /// </summary>
    public static bool CanSeeBuyerContact(Guid? viewerCompanyId, Guid buyerCompanyId, bool viewerIsSystemAdmin, Deal? deal) =>
        viewerIsSystemAdmin
        || (viewerCompanyId.HasValue && viewerCompanyId.Value == buyerCompanyId)
        || IsDealConfirmed(deal);
}
