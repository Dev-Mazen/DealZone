using Microsoft.AspNetCore.RateLimiting;
using DealZone.Api.Options;
using DealZone.Application.Common.Interfaces;
using DealZone.Application.Deals.DTOs;
using DealZone.Domain.Deals;
using DealZone.Domain.Exceptions;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace DealZone.Api.Controllers;

/// <summary>
/// Endpoints for B2B deal lifecycle, confirmations, fulfillment, cancellation, and disputes.
/// Route: /api/v1/deals
/// </summary>
[Tags("Deals")]
[Authorize]
[Route("api/v1/deals")]
public class DealsController : ApiControllerBase
{
    private readonly IDealService _dealService;

    public DealsController(IDealService dealService)
    {
        _dealService = dealService;
    }

    /// <summary>
    /// List current company's deals (as buyer or supplier) with pagination and optional status filter.
    /// </summary>
    [HttpGet("mine")]
    [HttpGet]
    [Authorize(Policy = "VerifiedCompany")]
    public async Task<IActionResult> GetMyDeals(
        [FromQuery] string? status,
        [FromQuery] int pageNumber = 1,
        [FromQuery] int pageSize = 20,
        CancellationToken cancellationToken = default)
    {
        var response = await _dealService.GetMyDealsAsync(status, pageNumber, pageSize, cancellationToken);
        return Ok(response);
    }

    /// <summary>
    /// Get details of an authorized deal. Accessible only to deal participants (buyer or supplier) or system admins.
    /// </summary>
    [Authorize(Policy = "VerifiedCompany")]
    [HttpGet("{id:guid}")]
    public async Task<IActionResult> GetDealById(Guid id, CancellationToken cancellationToken)
    {
        var response = await _dealService.GetDealByIdAsync(id, cancellationToken);
        return Ok(response);
    }

    /// <summary>
    /// Confirm deal participation. Moves deal to Confirmed once both buyer and supplier have confirmed.
    /// </summary>
    [Authorize(Policy = "VerifiedCompany")]
    [HttpPost("{id:guid}/confirm")]
    public async Task<IActionResult> ConfirmDeal(Guid id, [FromBody] ConfirmDealRequest? request, CancellationToken cancellationToken)
    {
        var response = await _dealService.ConfirmDealAsync(id, cancellationToken, request?.DeliveryAddress);
        return Ok(response);
    }

    /// <summary>
    /// Start work/fulfillment on a confirmed deal. Moves deal to InProgress.
    /// Accessible only to the supplier company.
    /// </summary>
    [Authorize(Policy = "SupplierSales")]
    [HttpPost("{id:guid}/start")]
    public async Task<IActionResult> StartDeal(Guid id, CancellationToken cancellationToken)
    {
        var response = await _dealService.StartDealAsync(id, cancellationToken);
        return Ok(response);
    }

    /// <summary>
    /// Buyer confirms the goods were received and match the spec (DepositPaid -> Delivered).
    /// </summary>
    [Authorize(Policy = "BuyerProcurement")]
    [HttpPost("{id:guid}/delivered")]
    public async Task<IActionResult> MarkDelivered(Guid id, CancellationToken cancellationToken)
    {
        var response = await _dealService.MarkDeliveredAsync(id, cancellationToken);
        return Ok(response);
    }

    /// <summary>
    /// Admin moves an order along the transition table (e.g. a Legacy order). Anything else returns 409.
    /// </summary>
    [HttpPost("{id:guid}/admin-status")]
    public async Task<IActionResult> AdminChangeStatus(Guid id, [FromBody] AdminChangeOrderStatusRequest request, CancellationToken cancellationToken)
    {
        if (!Enum.TryParse<OrderStatus>(request.Status, true, out var status) || !Enum.IsDefined(status))
            throw new DealZone.Application.Common.Exceptions.ValidationException(nameof(request.Status), $"Unknown order status '{request.Status}'.");
        var response = await _dealService.AdminChangeStatusAsync(id, status, request.Note, cancellationToken);
        return Ok(response);
    }

    /// <summary>
    /// Supplier confirms the balance receipt after delivery (Delivered -> Completed).
    /// </summary>
    [Authorize(Policy = "SupplierSales")]
    [HttpPost("{id:guid}/complete")]
    public async Task<IActionResult> CompleteDeal(Guid id, CancellationToken cancellationToken)
    {
        var response = await _dealService.CompleteDealAsync(id, cancellationToken);
        return Ok(response);
    }

    /// <summary>
    /// Request or execute deal cancellation with mandatory reason.
    /// Unilateral while AwaitingConfirmation; mutual agreement required once Confirmed or InProgress.
    /// </summary>
    [Authorize(Policy = "VerifiedCompany")]
    [HttpPost("{id:guid}/cancel")]
    public async Task<IActionResult> CancelDeal(
        Guid id,
        [FromBody] CancelDealRequest request,
        CancellationToken cancellationToken)
    {
        var response = await _dealService.CancelDealAsync(id, request, cancellationToken);
        return Ok(response);
    }

    /// <summary>
    /// Open a formal dispute on a deal, moving the deal to Disputed status and preserving prior state.
    /// </summary>
    [Authorize(Policy = "VerifiedCompany")]
    [HttpPost("{id:guid}/disputes")]
    public async Task<IActionResult> OpenDispute(
        Guid id,
        [FromBody] CreateDisputeRequest request,
        CancellationToken cancellationToken)
    {
        var response = await _dealService.OpenDisputeAsync(id, request, cancellationToken);
        return CreatedAtAction(nameof(GetDealById), new { id }, response);
    }

    /// <summary>
    /// List all disputes associated with a deal. Accessible to deal participants or system admins.
    /// </summary>
    [Authorize(Policy = "VerifiedCompany")]
    [HttpGet("{id:guid}/disputes")]
    public async Task<IActionResult> GetDealDisputes(Guid id, CancellationToken cancellationToken)
    {
        var response = await _dealService.GetDealDisputesAsync(id, cancellationToken);
        return Ok(response);
    }

    // ----- Dispute: the other party's reply and evidence from both sides -----

    /// <summary>One dispute with both sides' reply and evidence (the two parties and the admin).</summary>
    [Authorize]
    [HttpGet("{id:guid}/disputes/{disputeId:guid}")]
    public async Task<IActionResult> GetDispute(Guid id, Guid disputeId, [FromServices] IDisputeEvidenceService evidence, CancellationToken cancellationToken) =>
        Ok(await evidence.GetAsync(id, disputeId, cancellationToken));

    /// <summary>The party that did not open the dispute replies, once.</summary>
    [Authorize(Policy = "VerifiedCompany")]
    [HttpPost("{id:guid}/disputes/{disputeId:guid}/respond")]
    public async Task<IActionResult> RespondToDispute(
        Guid id, Guid disputeId, [FromBody] DisputeResponseRequest request,
        [FromServices] IDisputeEvidenceService evidence, CancellationToken cancellationToken) =>
        Ok(await evidence.RespondAsync(id, disputeId, request, cancellationToken));

    /// <summary>Either party adds an evidence file (JPG, PNG or PDF, same limit as receipts) with an optional note.</summary>
    [Authorize(Policy = "VerifiedCompany")]
    [HttpPost("{id:guid}/disputes/{disputeId:guid}/evidence")]
    [EnableRateLimiting(RateLimitPolicies.Upload)]
    [Consumes("multipart/form-data")]
    [RequestSizeLimit(6 * 1024 * 1024)]
    [RequestFormLimits(MultipartBodyLengthLimit = 6 * 1024 * 1024)]
    public async Task<IActionResult> AddDisputeEvidence(
        Guid id, Guid disputeId, [FromForm] string? note, IFormFile? file,
        [FromServices] IDisputeEvidenceService evidence, CancellationToken cancellationToken)
    {
        if (file is null || file.Length == 0)
            throw new DealZone.Application.Common.Exceptions.ValidationException("File", "An evidence file is required.", ErrorCodes.DisputeEvidenceEmpty);

        await using var stream = file.OpenReadStream();
        var response = await evidence.AddEvidenceAsync(id, disputeId, note, stream, file.FileName, file.Length, cancellationToken);
        return StatusCode(StatusCodes.Status201Created, response);
    }

    /// <summary>Download an evidence file (the two parties and the admin only).</summary>
    [Authorize]
    [HttpGet("{id:guid}/disputes/{disputeId:guid}/evidence/{evidenceId:guid}/file")]
    public async Task<IActionResult> DownloadDisputeEvidence(
        Guid id, Guid disputeId, Guid evidenceId, [FromServices] IDisputeEvidenceService evidence, CancellationToken cancellationToken)
    {
        var file = await evidence.GetFileAsync(id, disputeId, evidenceId, cancellationToken);
        Response.Headers["X-Content-Type-Options"] = "nosniff";
        return File(file.Content, file.ContentType, file.FileName);
    }
}
