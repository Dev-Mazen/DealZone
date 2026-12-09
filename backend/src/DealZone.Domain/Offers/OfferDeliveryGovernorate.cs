namespace DealZone.Domain.Offers;

/// <summary>A governorate a quote delivers to (when the scope is SelectedGovernorates).</summary>
public class OfferDeliveryGovernorate
{
    public Guid OfferId { get; set; }
    public Offer? Offer { get; set; }
    public string GovernorateCode { get; set; } = string.Empty;
}
