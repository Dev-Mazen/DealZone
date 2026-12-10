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
    SectorWaitingCounts? Waiting = null);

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
    Task<IReadOnlyList<SectorGateRow>> ListAsync(CancellationToken cancellationToken = default);

    /// <summary>Opens or closes a sector. Only root categories are sectors. Nothing is deleted or moved.</summary>
    /// <summary>RFQs submitted while their sector was closed (the demand test), newest first.</summary>
    Task<PagedResult<ClosedSectorDemandRow>> ListDemandAsync(ClosedSectorDemandFilter filter, CancellationToken cancellationToken = default);

    Task<SectorGateRow> SetOpenAsync(Guid sectorId, bool isOpen, CancellationToken cancellationToken = default);
}
