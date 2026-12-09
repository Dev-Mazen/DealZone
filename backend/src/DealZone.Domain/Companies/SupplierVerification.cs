using DealZone.Domain.Common;
using DealZone.Domain.Identity;

namespace DealZone.Domain.Companies;

/// <summary>
/// Verification level shown on the badge. Set only by the verification services, and every change appends a
/// <see cref="VerificationDecision"/> row (who, when, level), so it is never edited without a log.
/// </summary>
public enum VerificationLevel
{
    None = 0,
    /// <summary>Level 1: documents (commercial register + tax card; both optional, but they are the basis).</summary>
    Documents = 1,
    /// <summary>Level 2: field visit with the 6-point checklist (when one or both documents are missing).</summary>
    FieldVerified = 2,
}

/// <summary>
/// Which verification path a submitted request follows. Derived from the uploaded documents, never stored,
/// so it needs no status column: both documents → <see cref="Documents"/>; one or none → <see cref="FieldVisit"/>.
/// </summary>
public enum VerificationRoute
{
    Documents = 1,
    FieldVisit = 2,
}

/// <summary>The single rule for the verification path (P2 A-11). The CR and the tax card are both optional.</summary>
public static class VerificationRules
{
    /// <summary>True when both base documents (commercial register + tax card) are uploaded.</summary>
    public static bool HasBothBaseDocuments(IEnumerable<VerificationDocumentType> uploaded)
    {
        var set = uploaded as ICollection<VerificationDocumentType> ?? uploaded.ToList();
        return set.Contains(VerificationDocumentType.CommercialRegister) && set.Contains(VerificationDocumentType.TaxCard);
    }

    /// <summary>
    /// Suppliers: both documents → documents review (level 1); otherwise a field visit (level 2).
    /// Buyers have no field-visit path, so they always follow the documents route.
    /// </summary>
    public static VerificationRoute RouteFor(CompanyType companyType, IEnumerable<VerificationDocumentType> uploaded)
    {
        if (companyType != CompanyType.Supplier) return VerificationRoute.Documents;
        return HasBothBaseDocuments(uploaded) ? VerificationRoute.Documents : VerificationRoute.FieldVisit;
    }

    /// <summary>The base documents a company still has not uploaded (CR, tax card).</summary>
    public static IReadOnlyList<VerificationDocumentType> MissingBaseDocuments(IEnumerable<VerificationDocumentType> uploaded)
    {
        var set = uploaded.ToHashSet();
        var missing = new List<VerificationDocumentType>();
        if (!set.Contains(VerificationDocumentType.CommercialRegister)) missing.Add(VerificationDocumentType.CommercialRegister);
        if (!set.Contains(VerificationDocumentType.TaxCard)) missing.Add(VerificationDocumentType.TaxCard);
        return missing;
    }

    /// <summary>A base document is one of the two that decide the route.</summary>
    public static bool IsBaseDocument(VerificationDocumentType type) =>
        type is VerificationDocumentType.CommercialRegister or VerificationDocumentType.TaxCard;
}

/// <summary>The 6 points of the field-visit checklist. Data, not code paths: a point is one row in <see cref="SupplierFieldVisitCheck"/>.</summary>
public enum FieldVisitPoint
{
    /// <summary>Photo of the shop + GPS coordinates.</summary>
    ShopPhotoGps = 1,
    /// <summary>Owner's national ID was seen and the name matches. Neither the ID image nor its number is ever stored.</summary>
    OwnerIdentity = 2,
    /// <summary>Years active (number).</summary>
    YearsActive = 3,
    /// <summary>3 customer references (business names only).</summary>
    CustomerReferences = 4,
    /// <summary>A sample was received.</summary>
    Sample = 5,
    /// <summary>Whether the supplier issues invoices (yes / no, both are a valid answer).</summary>
    Invoices = 6,
}

public enum FieldVisitStatus
{
    InProgress = 0,
    Completed = 1,
}

/// <summary>One admin field visit to a supplier (level 2 verification).</summary>
public class SupplierFieldVisit : BaseEntity
{
    public Guid CompanyId { get; set; }
    public Company Company { get; set; } = null!;

    public FieldVisitStatus Status { get; set; } = FieldVisitStatus.InProgress;
    public DateTimeOffset StartedAtUtc { get; set; }
    public Guid StartedByUserId { get; set; }
    public DateTimeOffset? CompletedAtUtc { get; set; }
    public Guid? CompletedByUserId { get; set; }

    /// <summary>Shop photo (validated image) and its GPS position.</summary>
    public string? PhotoStorageKey { get; set; }
    public string? PhotoContentType { get; set; }
    public decimal? Latitude { get; set; }
    public decimal? Longitude { get; set; }

    public ICollection<SupplierFieldVisitCheck> Checks { get; set; } = [];
}

/// <summary>One checklist point, stored with its date and the admin who checked it.</summary>
public class SupplierFieldVisitCheck : BaseEntity
{
    public Guid VisitId { get; set; }
    public SupplierFieldVisit Visit { get; set; } = null!;

    public FieldVisitPoint Point { get; set; }
    public bool Passed { get; set; }

    /// <summary>Short value for the point (years, reference names, sample note, "yes"/"no"). Always null for <see cref="FieldVisitPoint.OwnerIdentity"/>.</summary>
    public string? Value { get; set; }

    public DateTimeOffset CheckedAtUtc { get; set; }
    public Guid CheckedByUserId { get; set; }
    public User? CheckedByUser { get; set; }
    /// <summary>Admin's name at the time of the check (kept even if the account changes).</summary>
    public string CheckedByName { get; set; } = string.Empty;
}

public static class SupplierProfileRules
{
    /// <summary>Years active from the founding year; null when unknown.</summary>
    public static int? YearsActive(int? establishedYear, DateTimeOffset now) =>
        establishedYear is { } y && y > 1800 && y <= now.Year ? now.Year - y : null;
}
