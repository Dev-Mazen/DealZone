using DealZone.Application.Common.Models;

namespace DealZone.Application.Admin.DTOs;

/// <summary>
/// One sector (a root material category) and its gate state. The counts are the demand signal the admin
/// uses to decide when a sector can open: RFQs received and the buyers behind them.
/// </summary>
public record SectorGateRow(
    Guid Id,
    string Code,
    string NameAr,
    string NameEn,
    int DisplayOrder,
    bool IsOpen,
    int RfqCount,
    int DistinctBuyers,
    int ActiveProducts,
    SectorWaitingCounts? Waiting = null,
    SectorWaitingDemand? Demand = null,
    SectorLastChange? LastChange = null,
    bool IsArchived = false);

/// <summary>
/// Round two (A-04): what is waiting in a closed sector besides registered companies. Waiting RFQs are the buyers'
/// demand stored while the sector was closed; the value is the sum of the budgets buyers wrote (a rough figure,
/// <see cref="RfqsWithoutBudget"/> of them gave none). Waiting products are the suppliers' listings hidden until opening.
/// </summary>
public record SectorWaitingDemand(
    int WaitingRfqs,
    int WaitingRfqBuyers,
    decimal RoughValue,
    int RfqsWithoutBudget,
    int WaitingProducts,
    int WaitingProductSuppliers);

/// <summary>Who last opened or closed the sector, and when (the admin audit).</summary>
public record SectorLastChange(bool IsOpen, string? ByEmail, DateTimeOffset AtUtc);

/// <summary>What opening the sector will do, shown in the confirm dialog before the admin commits.</summary>
public record SectorOpenPreview(
    int CompaniesToNotify,
    int BuyersToNotify,
    int SuppliersToNotify,
    int WaitingRfqs,
    int WaitingProducts);

/// <summary>
/// Phase 3.5, Stage-Gate inputs for a sector: companies registered in it (open or closed), split by type, and how many of
/// them agreed to be told when it opens (Law 151/2020). Counts only, no contact data.
/// </summary>
public record SectorWaitingCounts(
    int Buyers,
    int BuyersConsented,
    int Suppliers,
    int SuppliersConsented);

public record SetSectorOpenRequest(bool IsOpen);

/// <summary>Filters of the closed-sector demand list. Dates are inclusive (UTC).</summary>
public record ClosedSectorDemandFilter(
    Guid? SectorId = null,
    DateTimeOffset? FromUtc = null,
    DateTimeOffset? ToUtc = null,
    int PageNumber = 1,
    int PageSize = 20);

/// <summary>
/// One RFQ that arrived while its sector was closed. No contact data: the buyer is shown by trade name only.
/// Material, quantity and unit are those of the first line (<see cref="ItemCount"/> says how many lines there are).
/// </summary>
public record ClosedSectorDemandRow(
    Guid RfqId,
    string RfqNumber,
    Guid SectorId,
    string SectorCode,
    string SectorNameAr,
    string SectorNameEn,
    string MaterialName,
    decimal Quantity,
    string UnitCode,
    string UnitNameAr,
    string UnitNameEn,
    int ItemCount,
    string DeliveryGovernorate,
    string BuyerTradeName,
    DateTimeOffset SubmittedAtUtc);

public interface ISectorAdminService
{
    /// <summary>Sectors (root categories). Archived ones only when the admin asks for them (history view).</summary>
    Task<IReadOnlyList<SectorGateRow>> ListAsync(CancellationToken cancellationToken = default, bool includeArchived = false);

    /// <summary>Opens or closes a sector. Only root categories are sectors. Nothing is deleted or moved.</summary>
    /// <summary>RFQs submitted while their sector was closed (the demand test), newest first.</summary>
    Task<PagedResult<ClosedSectorDemandRow>> ListDemandAsync(ClosedSectorDemandFilter filter, CancellationToken cancellationToken = default);

    Task<SectorGateRow> SetOpenAsync(Guid sectorId, bool isOpen, CancellationToken cancellationToken = default);

    /// <summary>How many companies would be notified, and how many waiting RFQs/products are affected, if the sector opened now.</summary>
    Task<SectorOpenPreview> PreviewOpenAsync(Guid sectorId, CancellationToken cancellationToken = default);

    /// <summary>CSV (UTF-8 with BOM) of the companies waiting in a sector that agreed to be contacted. Non-consenting companies are never included.</summary>
    Task<byte[]> ExportConsentingCompaniesCsvAsync(Guid sectorId, CancellationToken cancellationToken = default);
}
