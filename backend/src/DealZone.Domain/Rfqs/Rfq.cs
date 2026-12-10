using DealZone.Domain.Catalog;
using DealZone.Domain.Common;
using DealZone.Domain.Companies;
using DealZone.Domain.Offers;

namespace DealZone.Domain.Rfqs;

public class Rfq : AuditableEntity, ISoftDelete, IConcurrencyToken
{
    public string RfqNumber { get; set; } = string.Empty;

    public Guid BuyerCompanyId { get; set; }
    public Company? BuyerCompany { get; set; }

    public string Title { get; set; } = string.Empty;
    public string? Description { get; set; }

    public RfqStatus Status { get; set; } = RfqStatus.Draft;

    public string DeliveryGovernorate { get; set; } = string.Empty;
    /// <summary>Code in the Governorates table (mapped from <see cref="DeliveryGovernorate"/>; the text column is kept).</summary>
    public string? DeliveryGovernorateCode { get; set; }
    public string DeliveryCity { get; set; } = string.Empty;
    public string DeliveryAddress { get; set; } = string.Empty;

    /// <summary>
    /// True when the RFQ was submitted while its sector was closed (the demand test). Set once at submit time
    /// and never changed afterwards, even when the sector opens later.
    /// </summary>
    public bool ClosedSectorDemand { get; set; }

    /// <summary>Set when the sector opened while this demand was still waiting: the buyer is asked to confirm.</summary>
    public DateTimeOffset? DemandSectorOpenedAtUtc { get; set; }

    /// <summary>The buyer confirmed they still need it after the sector opened; only then is it routed to suppliers.</summary>
    public DateTimeOffset? DemandConfirmedAtUtc { get; set; }

    /// <summary>Stored as demand in a closed sector and not yet confirmed: not routed, not visible to suppliers.</summary>
    public bool IsWaitingForSector => ClosedSectorDemand && DemandConfirmedAtUtc == null;

    public Guid? TargetCategoryId { get; set; }
    public MaterialCategory? TargetCategory { get; set; }

    public Guid? TargetSupplierCompanyId { get; set; }
    public Company? TargetSupplierCompany { get; set; }

    public DateTimeOffset? RequiredDeliveryDateUtc { get; set; }
    public DateTimeOffset ClosingDateUtc { get; set; }
    public DateTimeOffset? PublishedAtUtc { get; set; }

    public decimal? TargetBudget { get; set; }
    public string Currency { get; set; } = "EGP";
    public string? Notes { get; set; }

    // Awarding / Resolution
    public Guid? AwardedOfferId { get; set; }
    public Offer? AwardedOffer { get; set; }
    public DateTimeOffset? AwardedAtUtc { get; set; }
    public Guid? AwardedByUserId { get; set; }
    public string? AwardRationale { get; set; }

    public DateTimeOffset? ReopenedAtUtc { get; set; }
    public int ReopenedCount { get; set; }
    public string? CancellationReason { get; set; }

    // ISoftDelete
    public bool IsDeleted { get; set; }
    public DateTimeOffset? DeletedAtUtc { get; set; }
    public string? DeletedBy { get; set; }

    // IConcurrencyToken
    public byte[] RowVersion { get; set; } = [];

    // Line items
    public ICollection<RfqItem> Items { get; set; } = [];

    // Offers
    public ICollection<Offer> Offers { get; set; } = [];
}
