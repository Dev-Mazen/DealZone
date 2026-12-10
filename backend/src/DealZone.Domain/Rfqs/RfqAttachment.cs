using DealZone.Domain.Common;

namespace DealZone.Domain.Rfqs;

/// <summary>An optional photo the buyer attached to an RFQ (the fabric they want). Metadata is stripped before storing.</summary>
public class RfqAttachment : AuditableEntity
{
    public Guid RfqId { get; set; }
    public Rfq? Rfq { get; set; }

    /// <summary>Opaque key in <c>IFileStorageService</c>.</summary>
    public string StorageKey { get; set; } = string.Empty;
    public string ContentType { get; set; } = string.Empty;
    public long SizeBytes { get; set; }
    public int SortOrder { get; set; }
}
