using Microsoft.AspNetCore.RateLimiting;
using DealZone.Api.Options;
using DealZone.Api.Infrastructure;
using DealZone.Application.Common.Features;
using DealZone.Application.Common.Interfaces;
using DealZone.Application.Common.Validation;
using DealZone.Application.Purchasing.DTOs;
using FluentValidation;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace DealZone.Api.Controllers;

/// <summary>
/// Direct catalog purchasing endpoints for verified buyers to procure industrial materials
/// directly without RFQs. Creates a Deal awaiting the supplier's confirmation (status AwaitingQuotes), then the same PO flow.
/// Route: /api/v1/purchases
/// </summary>
[Tags("Purchases")]
[Authorize]
[Route("api/v1/purchases")]
[Route("api/v1/purchasing")]
public class PurchasesController : ApiControllerBase
{
    private readonly IPurchasingService _purchasingService;

    public PurchasesController(IPurchasingService purchasingService)
    {
        _purchasingService = purchasingService;
    }

    /// <summary>
    /// Place a direct purchase order for an eligible catalog product.
    /// Server calculates pricing, validates MOQ and stock availability, snaps commercial terms,
    /// and atomically creates a commercial agreement deal.
    /// </summary>
    [RequireFeature(FeatureFlagNames.DirectPurchase)]
    [HttpPost("direct")]
    [EnableRateLimiting(RateLimitPolicies.Write)]
    [Authorize(Policy = "BuyerProcurement")]
    [ProducesResponseType(typeof(DirectPurchaseResponse), StatusCodes.Status201Created)]
    [ProducesResponseType(StatusCodes.Status400BadRequest)]
    [ProducesResponseType(StatusCodes.Status403Forbidden)]
    [ProducesResponseType(StatusCodes.Status409Conflict)]
    public async Task<IActionResult> CreateDirectPurchase(
        [FromBody] CreateDirectPurchaseRequest request,
        [FromServices] IValidator<CreateDirectPurchaseRequest> validator,
        CancellationToken cancellationToken)
    {
        await validator.ValidateAndThrowDomainAsync(request, cancellationToken);
        var result = await _purchasingService.CreateDirectPurchaseAsync(request, cancellationToken);
        return CreatedAtAction(nameof(GetPurchaseById), new { id = result.Id }, result);
    }

    /// <summary>
    /// Get direct purchase orders for the caller's company (as buyer or supplier).
    /// </summary>
    [HttpGet("mine")]
    [Authorize(Policy = "VerifiedCompany")]
    [ProducesResponseType(typeof(DealZone.Application.Common.Models.PagedResult<DirectPurchaseResponse>), StatusCodes.Status200OK)]
    public async Task<IActionResult> GetMyPurchases(
        [FromQuery] DirectPurchaseFilter filter,
        CancellationToken cancellationToken)
    {
        var result = await _purchasingService.GetDirectPurchasesAsync(filter, cancellationToken);
        return Ok(result);
    }

    /// <summary>
    /// Get details of a specific direct purchase order.
    /// </summary>
    [HttpGet("{id:guid}")]
    [Authorize(Policy = "VerifiedCompany")]
    [ProducesResponseType(typeof(DirectPurchaseResponse), StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status403Forbidden)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    public async Task<IActionResult> GetPurchaseById(Guid id, CancellationToken cancellationToken)
    {
        var result = await _purchasingService.GetDirectPurchaseByIdAsync(id, cancellationToken);
        return Ok(result);
    }

    /// <summary>Supplier confirms a direct order as listed, or with a new unit price that the buyer must accept. Id = deal or purchase id.</summary>
    [RequireFeature(FeatureFlagNames.DirectPurchase)]
    [HttpPost("orders/{id:guid}/respond")]
    [Authorize(Policy = "VerifiedCompany")]
    [ProducesResponseType(typeof(DirectPurchaseResponse), StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status400BadRequest)]
    [ProducesResponseType(StatusCodes.Status403Forbidden)]
    [ProducesResponseType(StatusCodes.Status409Conflict)]
    public async Task<IActionResult> RespondToOrder(
        Guid id,
        [FromBody] SupplierOrderResponseRequest request,
        [FromServices] IValidator<SupplierOrderResponseRequest> validator,
        CancellationToken cancellationToken)
    {
        await validator.ValidateAndThrowDomainAsync(request, cancellationToken);
        return Ok(await _purchasingService.RespondToOrderAsync(id, request, cancellationToken));
    }

    /// <summary>Buyer accepts the supplier's new price.</summary>
    [RequireFeature(FeatureFlagNames.DirectPurchase)]
    [HttpPost("orders/{id:guid}/accept-price")]
    [Authorize(Policy = "VerifiedCompany")]
    [ProducesResponseType(typeof(DirectPurchaseResponse), StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status403Forbidden)]
    [ProducesResponseType(StatusCodes.Status409Conflict)]
    public async Task<IActionResult> AcceptRevisedPrice(Guid id, CancellationToken cancellationToken) =>
        Ok(await _purchasingService.AcceptRevisedPriceAsync(id, cancellationToken));

    /// <summary>Supplier declines, or buyer withdraws / rejects the new price, before the order is confirmed.</summary>
    [RequireFeature(FeatureFlagNames.DirectPurchase)]
    [HttpPost("orders/{id:guid}/decline")]
    [Authorize(Policy = "VerifiedCompany")]
    [ProducesResponseType(typeof(DirectPurchaseResponse), StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status400BadRequest)]
    [ProducesResponseType(StatusCodes.Status403Forbidden)]
    [ProducesResponseType(StatusCodes.Status409Conflict)]
    public async Task<IActionResult> DeclineOrder(
        Guid id,
        [FromBody] DeclineDirectOrderRequest request,
        [FromServices] IValidator<DeclineDirectOrderRequest> validator,
        CancellationToken cancellationToken)
    {
        await validator.ValidateAndThrowDomainAsync(request, cancellationToken);
        return Ok(await _purchasingService.DeclineOrderAsync(id, request, cancellationToken));
    }
}

