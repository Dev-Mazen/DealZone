using DealZone.Application.Common.Models;
using DealZone.Application.Purchasing.DTOs;

namespace DealZone.Application.Common.Interfaces;

public interface IPurchasingService
{
    Task<DirectPurchaseResponse> CreateDirectPurchaseAsync(
        CreateDirectPurchaseRequest request,
        CancellationToken cancellationToken = default);

    Task<PagedResult<DirectPurchaseResponse>> GetDirectPurchasesAsync(
        DirectPurchaseFilter filter,
        CancellationToken cancellationToken = default);

    Task<DirectPurchaseResponse> GetDirectPurchaseByIdAsync(
        Guid id,
        CancellationToken cancellationToken = default);

    /// <summary>Supplier confirms a direct order (AwaitingQuotes → Confirmed) or sets a new price (→ QuotesReceived).</summary>
    Task<DirectPurchaseResponse> RespondToOrderAsync(Guid dealId, SupplierOrderResponseRequest request, CancellationToken cancellationToken = default);

    /// <summary>Buyer accepts the supplier's new price (QuotesReceived → Confirmed).</summary>
    Task<DirectPurchaseResponse> AcceptRevisedPriceAsync(Guid dealId, CancellationToken cancellationToken = default);

    /// <summary>Supplier declines, or buyer withdraws / rejects the new price, before the order is confirmed (→ Cancelled).</summary>
    Task<DirectPurchaseResponse> DeclineOrderAsync(Guid dealId, DeclineDirectOrderRequest request, CancellationToken cancellationToken = default);
}

