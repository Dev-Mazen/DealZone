using DealZone.Domain.Common;
using DealZone.Domain.Companies;
using DealZone.Domain.Identity;

namespace DealZone.Domain.Deals;

public class DealDispute : BaseEntity
{
    public Guid DealId { get; set; }
    public Deal Deal { get; set; } = null!;

    public Guid OpenedByCompanyId { get; set; }
    public Company? OpenedByCompany { get; set; }

    public Guid OpenedByUserId { get; set; }
    public User OpenedByUser { get; set; } = null!;

    public DisputeCategory Category { get; set; } = DisputeCategory.Other;
    public string Reason { get; set; } = string.Empty;
    public string Description { get; set; } = string.Empty;

    public DisputeStatus Status { get; set; } = DisputeStatus.Open;
    public DisputeResolutionAction? ResolutionAction { get; set; }
    public string? ResolutionNotes { get; set; }

    /// <summary>Set when <see cref="ResolutionAction"/> is ReturnToStatus: the status the admin moved the deal back to.</summary>
    public OrderStatus? ResolutionTargetStatus { get; set; }
    /// <summary>Who the admin sided with. Only informs the company profile counts; it never changes ratings.</summary>
    public DisputeFavor? ResolutionFavor { get; set; }

    // The other party's reply (one per dispute; more material goes in as evidence)
    public Guid? RespondedByCompanyId { get; set; }
    public Guid? RespondedByUserId { get; set; }
    public string? ResponseNote { get; set; }
    public DateTimeOffset? RespondedAtUtc { get; set; }

    public ICollection<DisputeEvidence> Evidence { get; set; } = [];

    public Guid? ResolvedByUserId { get; set; }
    public User? ResolvedByUser { get; set; }

    public DateTimeOffset OpenedAtUtc { get; set; } = DateTimeOffset.UtcNow;
    public DateTimeOffset? ResolvedAtUtc { get; set; }
}
