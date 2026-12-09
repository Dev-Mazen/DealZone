using DealZone.Domain.Common;

namespace DealZone.Domain.Catalog;

public class MaterialCategory : BaseEntity
{
    public Guid? ParentCategoryId { get; set; }
    public MaterialCategory? ParentCategory { get; set; }

    public string Code { get; set; } = string.Empty;
    public string NameAr { get; set; } = string.Empty;
    public string NameEn { get; set; } = string.Empty;
    public string? DescriptionAr { get; set; }
    public string? DescriptionEn { get; set; }

    public int DisplayOrder { get; set; }
    public bool IsActive { get; set; } = true;
    public bool IsArchived { get; set; } = false;

    /// <summary>
    /// Sector gate (meaningful on root categories = sectors). A closed sector is hidden from the marketplace
    /// and is not routed to suppliers; RFQs for it are still accepted and stored as demand. Managed by the admin.
    /// </summary>
    public bool IsOpen { get; set; } = true;

    /// <summary>
    /// Spec template of a sector (root categories only): JSON with the field definitions the RFQ form asks for.
    /// Data, not code: the admin side can change it without a release. Null = no template (free text only).
    /// </summary>
    public string? SpecTemplateJson { get; set; }
    public DateTimeOffset CreatedAtUtc { get; set; } = DateTimeOffset.UtcNow;

    public ICollection<MaterialCategory> SubCategories { get; set; } = [];
    public ICollection<Material> Materials { get; set; } = [];
}

