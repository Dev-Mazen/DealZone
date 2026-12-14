using DealZone.Domain.Common;
using DealZone.Domain.Identity;

namespace DealZone.Domain.Companies;

public class Company : AuditableEntity, ISoftDelete, IConcurrencyToken
{
    public string LegalName { get; set; } = string.Empty;
    public string TradeName { get; set; } = string.Empty;
    public string IndustrySector { get; set; } = string.Empty;
    /// <summary>
    /// Phase 3.5: the sector (root category) the company picked at registration. Null for older rows, which are
    /// resolved from <see cref="IndustrySector"/> through the configured keywords. Open or closed is always read
    /// from the sector table, never stored here.
    /// </summary>
    public Guid? SectorId { get; set; }
    /// <summary>Consent (Law 151/2020) to be told when a closed sector opens. Stored only with <see cref="NotifyConsentAtUtc"/>.</summary>
    public bool NotifyOnSectorOpen { get; set; }
    public DateTimeOffset? NotifyConsentAtUtc { get; set; }
    public string City { get; set; } = string.Empty;
    public string Governorate { get; set; } = string.Empty;
    /// <summary>Code in the Governorates table (mapped from <see cref="Governorate"/>; the text column is kept).</summary>
    public string? GovernorateCode { get; set; }
    public string? Description { get; set; }
    public string? Website { get; set; }

    public CompanyType CompanyType { get; set; }

    public CompanyVerificationStatus VerificationStatus { get; set; } = CompanyVerificationStatus.Pending;
    public DateTimeOffset? VerifiedAtUtc { get; set; }
    public Guid? VerifiedByUserId { get; set; }
    public User? VerifiedByUser { get; set; }
    public string? RejectionReason { get; set; }

    /// <summary>Badge level (item 14). Changed only by the verification services, each change logged in <see cref="VerificationDecisions"/>.</summary>
    public VerificationLevel VerificationLevel { get; set; } = VerificationLevel.None;

    /// <summary>
    /// Which verification method(s) the company chose (documents, field visit, both). The two statuses below are
    /// independent; <see cref="VerificationStatus"/> is the overall result computed from the selected ones.
    /// </summary>
    public VerificationMethod VerificationMethod { get; set; } = VerificationMethod.None;
    public CompanyVerificationStatus DocumentsVerificationStatus { get; set; } = CompanyVerificationStatus.Pending;
    public CompanyVerificationStatus FieldVisitVerificationStatus { get; set; } = CompanyVerificationStatus.Pending;

    // Supplier profile (item 14): shown before confirmation.
    /// <summary>Minimum order, free text such as "500 m" or "1 ton".</summary>
    public string? MinimumOrder { get; set; }
    /// <summary>Self-declared, then confirmed by the field visit's "invoices" point.</summary>
    public bool? IssuesInvoices { get; set; }
    /// <summary>Founding year; years active are computed from it.</summary>
    public int? EstablishedYear { get; set; }

    public Guid PrimaryContactUserId { get; set; }
    public User PrimaryContactUser { get; set; } = null!;

    public bool IsActive { get; set; } = true;

    // ISoftDelete
    public bool IsDeleted { get; set; }
    public DateTimeOffset? DeletedAtUtc { get; set; }
    public string? DeletedBy { get; set; }

    // IConcurrencyToken
    public byte[] RowVersion { get; set; } = [];

    // Navigations
    public CompanyContactDetails? ContactDetails { get; set; }
    public ICollection<CompanyMember> Members { get; set; } = [];
    public ICollection<VerificationDocument> VerificationDocuments { get; set; } = [];
    public ICollection<VerificationDecision> VerificationDecisions { get; set; } = [];
    public ICollection<SupplierFieldVisit> FieldVisits { get; set; } = [];

    public bool CanPerformCommercialActivities => IsActive && !IsDeleted && VerificationStatus == CompanyVerificationStatus.Approved;
}

