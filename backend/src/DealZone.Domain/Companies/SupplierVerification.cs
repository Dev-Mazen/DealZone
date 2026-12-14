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

/// <summary>
/// The verification method(s) a company chose: documents, a field visit, or both. Flags, so a new method is a new bit.
/// <see cref="None"/> = not chosen yet (or an older company, resolved by <see cref="VerificationRules.EnsureMethod"/>).
/// </summary>
[Flags]
public enum VerificationMethod
{
    None = 0,
    Documents = 1,
    FieldVisit = 2,
    Both = Documents | FieldVisit,
}

/// <summary>The basic company information a company must have before it can open verification.</summary>
public static class CompanyProfileRules
{
    public static bool IsComplete(Company c) =>
        !string.IsNullOrWhiteSpace(c.TradeName)
        && (c.SectorId.HasValue || !string.IsNullOrWhiteSpace(c.IndustrySector))
        && !string.IsNullOrWhiteSpace(c.City)
        && !string.IsNullOrWhiteSpace(c.Governorate)
        && c.ContactDetails is { } d
        && !string.IsNullOrWhiteSpace(d.CorporateEmail)
        && !string.IsNullOrWhiteSpace(d.CorporatePhone)
        && !string.IsNullOrWhiteSpace(d.AddressLine1);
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
    /// Buyers and suppliers follow the same route: both documents → documents review (level 1);
    /// otherwise a field visit (level 2). <paramref name="companyType"/> is kept for call-site compatibility.
    /// </summary>
    public static VerificationRoute RouteFor(CompanyType companyType, IEnumerable<VerificationDocumentType> uploaded)
    {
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

    public static bool Includes(VerificationMethod method, VerificationMethod part) => (method & part) == part;

    /// <summary>
    /// Older companies have no stored method: derive it once from what they already have (the documents route, plus the
    /// badge level when it was earned by the other path) and copy the overall status to the matching track.
    /// Same rule as the AddVerificationMethods migration.
    /// </summary>
    public static void EnsureMethod(Company c, IEnumerable<VerificationDocumentType> uploaded)
    {
        if (c.VerificationMethod != VerificationMethod.None) return;
        var both = HasBothBaseDocuments(uploaded);
        var method = both ? VerificationMethod.Documents : VerificationMethod.FieldVisit;
        if (c.VerificationStatus == CompanyVerificationStatus.Approved)
        {
            if (c.VerificationLevel == VerificationLevel.FieldVerified)
                method = both ? VerificationMethod.Both : VerificationMethod.FieldVisit;
            else
                method = VerificationMethod.Documents;
        }
        c.VerificationMethod = method;
        if (c.VerificationStatus == CompanyVerificationStatus.Approved)
        {
            if (Includes(method, VerificationMethod.Documents)) c.DocumentsVerificationStatus = CompanyVerificationStatus.Approved;
            if (Includes(method, VerificationMethod.FieldVisit)) c.FieldVisitVerificationStatus = CompanyVerificationStatus.Approved;
        }
        else if (method == VerificationMethod.Documents) c.DocumentsVerificationStatus = c.VerificationStatus;
        else c.FieldVisitVerificationStatus = c.VerificationStatus;
    }

    /// <summary>
    /// The overall status and badge level follow the selected methods only. Approved needs every selected method
    /// approved; otherwise a method under review wins, then changes required, then rejected. The two method statuses
    /// stay independent: this only reads them.
    /// </summary>
    public static void Recompute(Company c)
    {
        var tracks = new List<CompanyVerificationStatus>();
        if (Includes(c.VerificationMethod, VerificationMethod.Documents)) tracks.Add(c.DocumentsVerificationStatus);
        if (Includes(c.VerificationMethod, VerificationMethod.FieldVisit)) tracks.Add(c.FieldVisitVerificationStatus);
        if (tracks.Count == 0) return;

        c.VerificationStatus =
            tracks.All(t => t == CompanyVerificationStatus.Approved) ? CompanyVerificationStatus.Approved
            : tracks.Contains(CompanyVerificationStatus.UnderReview) ? CompanyVerificationStatus.UnderReview
            : tracks.Contains(CompanyVerificationStatus.ChangesRequired) ? CompanyVerificationStatus.ChangesRequired
            : tracks.Contains(CompanyVerificationStatus.Rejected) ? CompanyVerificationStatus.Rejected
            : CompanyVerificationStatus.Pending;

        c.VerificationLevel = c.VerificationStatus != CompanyVerificationStatus.Approved ? VerificationLevel.None
            : Includes(c.VerificationMethod, VerificationMethod.FieldVisit) ? VerificationLevel.FieldVerified
            : VerificationLevel.Documents;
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

/// <summary>Where a supplier's "issues invoices" value comes from. Shown next to the value.</summary>
public static class InvoicesSource
{
    public const string TaxCard = "TaxCard";
    public const string FieldVisit = "FieldVisit";
    /// <summary>Legacy: the answer the company typed in its own profile before it was derived. Never verified.</summary>
    public const string Profile = "Profile";
}

public static class SupplierProfileRules
{
    /// <summary>
    /// "Issues invoices" is derived, never asked twice: an approved tax card means yes; otherwise the field-visit
    /// Invoices point decides; otherwise only an old self-declared answer (if any) is kept, labelled as such.
    /// </summary>
    public static (bool? Value, string? Source) ResolveIssuesInvoices(bool taxCardApproved, bool? fieldVisitAnswer, bool? legacyProfileAnswer)
    {
        if (taxCardApproved) return (true, InvoicesSource.TaxCard);
        if (fieldVisitAnswer is { } v) return (v, InvoicesSource.FieldVisit);
        if (legacyProfileAnswer is { } l) return (l, InvoicesSource.Profile);
        return (null, null);
    }

    /// <summary>Years active from the founding year; null when unknown.</summary>
    public static int? YearsActive(int? establishedYear, DateTimeOffset now) =>
        establishedYear is { } y && y > 1800 && y <= now.Year ? now.Year - y : null;
}
