using DealZone.Application.Deals.DTOs;
using DealZone.Domain.Deals;

namespace DealZone.Application.Common.Interfaces;

/// <summary>Numbered purchase orders (DZ-0001…): issue once, never edit, cancel and reissue with a new number.</summary>
public interface IPurchaseOrderService
{
    /// <summary>The active PO of the deal, issuing it on first use. Parties and admin only.</summary>
    Task<PurchaseOrderResponse> GetAsync(Guid dealId, CancellationToken cancellationToken = default);

    /// <summary>PDF in the requested language ("ar" RTL or "en").</summary>
    Task<PurchaseOrderPdf> GetPdfAsync(Guid dealId, string language, CancellationToken cancellationToken = default);

    /// <summary>Admin: cancel the active PO and issue a new number. Both parties must confirm again.</summary>
    Task<PurchaseOrderResponse> ReissueAsync(Guid dealId, ReissuePurchaseOrderRequest request, CancellationToken cancellationToken = default);

    /// <summary>Issues the PO for a tracked deal if it has none. Saves only the counter and the PO.</summary>
    Task<PurchaseOrder> EnsureIssuedAsync(Deal deal, CancellationToken cancellationToken = default);
}
