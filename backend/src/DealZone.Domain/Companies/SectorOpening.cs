using DealZone.Domain.Common;

namespace DealZone.Domain.Companies;

/// <summary>
/// Round two (A-05): the per-company/per-sector "we told you" marker. One row per company and sector, so closing and
/// reopening a sector never notifies the same company twice.
/// </summary>
public class SectorOpenNotice : BaseEntity
{
    public Guid SectorId { get; set; }
    public Guid CompanyId { get; set; }
    public DateTimeOffset NotifiedAtUtc { get; set; }
}

/// <summary>Admin audit of every open/close of a sector: who, when, and what the opening did.</summary>
public class SectorGateAudit : BaseEntity
{
    public Guid SectorId { get; set; }
    public bool IsOpen { get; set; }
    public Guid? ChangedByUserId { get; set; }
    /// <summary>Snapshot of the admin's e-mail at the time (internal staff only).</summary>
    public string? ChangedByEmail { get; set; }
    public DateTimeOffset ChangedAtUtc { get; set; }
    public int CompaniesNotified { get; set; }
    public int RfqsInvited { get; set; }
    public int ProductsReleased { get; set; }
}
