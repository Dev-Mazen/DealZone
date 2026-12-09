using DealZone.Application.Common.Interfaces;
using DealZone.Application.Deals.DTOs;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace DealZone.Api.Controllers;

/// <summary>
/// Numbered purchase order (DZ-0001…) of a deal and its PDF (Arabic RTL or English).
/// Route: /api/v1/deals/{dealId}/purchase-order
/// </summary>
[Tags("Deals")]
[Authorize]
[Route("api/v1/deals/{dealId:guid}/purchase-order")]
public class PurchaseOrdersController : ApiControllerBase
{
    private readonly IPurchaseOrderService _purchaseOrders;
    private readonly ICurrentUser _currentUser;

    public PurchaseOrdersController(IPurchaseOrderService purchaseOrders, ICurrentUser currentUser)
    {
        _purchaseOrders = purchaseOrders;
        _currentUser = currentUser;
    }

    /// <summary>The active PO (issued on first use). Mobile and detailed address only after both parties confirm.</summary>
    [HttpGet]
    public async Task<IActionResult> Get(Guid dealId, CancellationToken cancellationToken) =>
        Ok(await _purchaseOrders.GetAsync(dealId, cancellationToken));

    /// <summary>PDF in the given language (ar/en); defaults to the request language.</summary>
    [HttpGet("pdf")]
    public async Task<IActionResult> Pdf(Guid dealId, [FromQuery] string? lang, CancellationToken cancellationToken)
    {
        var pdf = await _purchaseOrders.GetPdfAsync(dealId, lang ?? _currentUser.Language, cancellationToken);
        Response.Headers["X-Content-Type-Options"] = "nosniff";
        return File(pdf.Content, "application/pdf", pdf.FileName);
    }

    /// <summary>Admin: cancel the active PO and issue a new number (before the deposit). Both parties confirm again.</summary>
    [HttpPost("reissue")]
    public async Task<IActionResult> Reissue(Guid dealId, [FromBody] ReissuePurchaseOrderRequest request, CancellationToken cancellationToken) =>
        Ok(await _purchaseOrders.ReissueAsync(dealId, request, cancellationToken));
}
