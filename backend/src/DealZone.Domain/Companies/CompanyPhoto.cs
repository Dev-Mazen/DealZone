using DealZone.Domain.Common;

namespace DealZone.Domain.Companies;

public enum CompanyPhotoKind
{
    Logo = 1,
    Workshop = 2,
    /// <summary>A marketplace product image; the product lists it in <c>CatalogProduct.ImageUrlsJson</c>.</summary>
    Product = 3,
}

/// <summary>A public photo owned by a company: logo, workshop or product image. Metadata is stripped before storing.</summary>
public class CompanyPhoto : AuditableEntity
{
    public Guid CompanyId { get; set; }
    public Company? Company { get; set; }

    public CompanyPhotoKind Kind { get; set; }
    public string StorageKey { get; set; } = string.Empty;
    public string ContentType { get; set; } = string.Empty;
    public long SizeBytes { get; set; }
    public int SortOrder { get; set; }
}
