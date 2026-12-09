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
    int ActiveProducts);

public record SetSectorOpenRequest(bool IsOpen);

public interface ISectorAdminService
{
    Task<IReadOnlyList<SectorGateRow>> ListAsync(CancellationToken cancellationToken = default);

    /// <summary>Opens or closes a sector. Only root categories are sectors. Nothing is deleted or moved.</summary>
    Task<SectorGateRow> SetOpenAsync(Guid sectorId, bool isOpen, CancellationToken cancellationToken = default);
}
