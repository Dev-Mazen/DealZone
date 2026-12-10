using DealZone.Domain.Common;

namespace DealZone.Domain.Offers;

/// <summary>An optional sample / stock photo the supplier attached to a quote. Metadata is stripped before storing.</summary>
public class OfferAttachment : AuditableEntity
{
    public Guid OfferId { get; set; }
    public Offer? Offer { get; set; }

    public string StorageKey { get; set; } = string.Empty;
    public string ContentType { get; set; } = string.Empty;
    public long SizeBytes { get; set; }
    public int SortOrder { get; set; }
}
