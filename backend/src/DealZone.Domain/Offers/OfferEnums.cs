namespace DealZone.Domain.Offers;

public enum OfferStatus
{
    Submitted = 0,
    UnderReview = 1,
    Accepted = 2,
    Rejected = 3,
    Superseded = 4,
    Withdrawn = 5,
    Expired = 6
}


/// <summary>Where a quote delivers. Stored as int; new values can be added without renumbering.</summary>
public enum DeliveryScope
{
    /// <summary>Delivers only to the governorates listed in <see cref="Offer.DeliveryGovernorates"/>.</summary>
    SelectedGovernorates = 1,
    /// <summary>Delivers anywhere in Egypt.</summary>
    AllEgypt = 2,
    /// <summary>No delivery: the buyer picks up from the supplier's warehouse (delivery cost 0).</summary>
    WarehousePickup = 3,
}
