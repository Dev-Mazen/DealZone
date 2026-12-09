using DealZone.Domain.Common;
using DealZone.Domain.Companies;

namespace DealZone.Domain.Deals;

/// <summary>
/// One piece of evidence on a dispute: an optional short note and/or one file (same rules as payment receipts:
/// JPG/PNG/PDF, size-limited, stored outside wwwroot). Either party of the deal may add evidence.
/// </summary>
public class DisputeEvidence : BaseEntity
{
    public Guid DisputeId { get; set; }
    public DealDispute Dispute { get; set; } = null!;

    public Guid UploadedByCompanyId { get; set; }
    public Company? UploadedByCompany { get; set; }
    public Guid UploadedByUserId { get; set; }

    public string? Note { get; set; }

    public string StorageKey { get; set; } = string.Empty;
    public string FileName { get; set; } = string.Empty;
    public string ContentType { get; set; } = string.Empty;
    public long SizeBytes { get; set; }

    public DateTimeOffset UploadedAtUtc { get; set; }
}
