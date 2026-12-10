using DealZone.Api.Options;
using Microsoft.AspNetCore.RateLimiting;
using System.Globalization;
using DealZone.Application.Common.Exceptions;
using DealZone.Application.Common.Interfaces;
using DealZone.Application.Deals.DTOs;
using DealZone.Domain.Exceptions;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace DealZone.Api.Controllers;

/// <summary>
/// Deposit and balance receipts of an order. Information only: DealZone never processes or holds money.
/// Route: /api/v1/deals/{dealId}/payments and /receipts
/// </summary>
[Tags("Deals")]
[Authorize]
[Route("api/v1/deals/{dealId:guid}")]
public class PaymentReceiptsController : ApiControllerBase
{
    // 5 MB file + form fields. The service enforces the configured limit again.
    private const long MaxRequestBytes = 6 * 1024 * 1024;

    private readonly IPaymentReceiptService _receipts;

    public PaymentReceiptsController(IPaymentReceiptService receipts)
    {
        _receipts = receipts;
    }

    /// <summary>Amounts from the PO (deposit %, balance), InstaPay helper limits, receipts and allowed actions.</summary>
    [HttpGet("payments")]
    public async Task<IActionResult> GetPayments(Guid dealId, CancellationToken cancellationToken) =>
        Ok(await _receipts.GetPaymentsAsync(dealId, cancellationToken));

    /// <summary>Buyer uploads a deposit or balance receipt (JPG, PNG or PDF, max 5 MB).</summary>
    [HttpPost("receipts")]
    [EnableRateLimiting(RateLimitPolicies.Upload)]
    [Consumes("multipart/form-data")]
    [RequestSizeLimit(MaxRequestBytes)]
    [RequestFormLimits(MultipartBodyLengthLimit = MaxRequestBytes)]
    public async Task<IActionResult> Upload(
        Guid dealId,
        [FromForm] string kind,
        [FromForm] string? amount,
        [FromForm] string method,
        [FromForm] string? transactionReference,
        IFormFile? file,
        CancellationToken cancellationToken)
    {
        if (file is null || file.Length == 0)
            throw new ValidationException("File", "A receipt file is required.", ErrorCodes.ReceiptFileRequired);

        // Parsed with the invariant culture so "1500.50" means the same on any server locale.
        if (!decimal.TryParse(amount, NumberStyles.Number, CultureInfo.InvariantCulture, out var parsedAmount))
            throw new ValidationException(nameof(amount), "The amount is not a valid number.", ErrorCodes.ReceiptAmountInvalid);

        await using var stream = file.OpenReadStream();
        var response = await _receipts.UploadReceiptAsync(
            dealId,
            new UploadPaymentReceiptRequest(kind, parsedAmount, method, transactionReference),
            stream,
            file.FileName,
            file.Length,
            cancellationToken);
        return StatusCode(StatusCodes.Status201Created, response);
    }

    /// <summary>Supplier: "I received it". Deposit → DepositPaid, balance → Completed.</summary>
    [HttpPost("receipts/{receiptId:guid}/confirm")]
    public async Task<IActionResult> Confirm(Guid dealId, Guid receiptId, CancellationToken cancellationToken) =>
        Ok(await _receipts.ConfirmReceiptAsync(dealId, receiptId, cancellationToken));

    /// <summary>Supplier: "It didn't arrive", with a reason. The buyer is notified and can upload again.</summary>
    [HttpPost("receipts/{receiptId:guid}/not-received")]
    public async Task<IActionResult> NotReceived(Guid dealId, Guid receiptId, [FromBody] ReceiptNotReceivedRequest request, CancellationToken cancellationToken) =>
        Ok(await _receipts.MarkNotReceivedAsync(dealId, receiptId, request, cancellationToken));

    /// <summary>Download the receipt file (the two parties of the order and the admin only).</summary>
    [HttpGet("receipts/{receiptId:guid}/file")]
    public async Task<IActionResult> Download(Guid dealId, Guid receiptId, CancellationToken cancellationToken)
    {
        var file = await _receipts.GetReceiptFileAsync(dealId, receiptId, cancellationToken);
        Response.Headers["X-Content-Type-Options"] = "nosniff";
        return File(file.Content, file.ContentType, file.FileName);
    }
}
