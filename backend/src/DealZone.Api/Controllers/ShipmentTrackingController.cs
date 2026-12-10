using DealZone.Application.Common.Interfaces;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;
using DealZone.Api.Options;

namespace DealZone.Api.Controllers;

/// <summary>
/// Provider-ready shipment tracking (item 16): one timeline whatever the source.
/// Driver details and the live link are filtered in the service, not in the UI.
/// </summary>
[Tags("Shipping")]
[Authorize]
public class ShipmentTrackingController : ApiControllerBase
{
    // 5 MB photo + form fields. The service enforces the configured limit again.
    private const long MaxRequestBytes = 6 * 1024 * 1024;

    private readonly IShipmentTrackingService _tracking;

    public ShipmentTrackingController(IShipmentTrackingService tracking)
    {
        _tracking = tracking;
    }

    /// <summary>The order's shipments with their timeline, and what the caller may do.</summary>
    [HttpGet("/api/v1/deals/{dealId:guid}/tracking")]
    public async Task<IActionResult> GetForDeal(Guid dealId, CancellationToken cancellationToken) =>
        Ok(await _tracking.GetForDealAsync(dealId, cancellationToken));

    /// <summary>Supplier opens a shipment. Only when the order is DepositPaid.</summary>
    [HttpPost("/api/v1/deals/{dealId:guid}/tracking")]
    public async Task<IActionResult> Open(Guid dealId, [FromBody] OpenShipmentRequest? request, CancellationToken cancellationToken) =>
        StatusCode(StatusCodes.Status201Created, await _tracking.OpenAsync(dealId, request ?? new OpenShipmentRequest(), cancellationToken));

    /// <summary>One-tap status change (with driver details on OutForDelivery, an optional goods photo and live link).</summary>
    [HttpPost("/api/v1/shipments/{shipmentId:guid}/tracking-events")]
    [EnableRateLimiting(RateLimitPolicies.Upload)]
    [Consumes("multipart/form-data")]
    [RequestSizeLimit(MaxRequestBytes)]
    [RequestFormLimits(MultipartBodyLengthLimit = MaxRequestBytes)]
    public async Task<IActionResult> Update(
        Guid shipmentId,
        [FromForm] string status,
        [FromForm] string? note,
        [FromForm] DateTimeOffset? eta,
        [FromForm] string? driverName,
        [FromForm] string? driverPhone,
        [FromForm] string? vehiclePlate,
        [FromForm] string? liveLocationUrl,
        IFormFile? photo,
        CancellationToken cancellationToken)
    {
        var request = new ShipmentUpdateRequest(status, note, eta, driverName, driverPhone, vehiclePlate, liveLocationUrl);
        if (photo is null || photo.Length == 0)
            return Ok(await _tracking.UpdateAsync(shipmentId, request, null, null, 0, cancellationToken));

        await using var stream = photo.OpenReadStream();
        return Ok(await _tracking.UpdateAsync(shipmentId, request, stream, photo.FileName, photo.Length, cancellationToken));
    }

    /// <summary>The goods photo of one event (the two parties of a confirmed order and the admin only).</summary>
    [HttpGet("/api/v1/shipments/{shipmentId:guid}/tracking-events/{eventId:guid}/photo")]
    public async Task<IActionResult> Photo(Guid shipmentId, Guid eventId, CancellationToken cancellationToken)
    {
        var file = await _tracking.GetPhotoAsync(shipmentId, eventId, cancellationToken);
        Response.Headers["X-Content-Type-Options"] = "nosniff";
        return File(file.Content, file.ContentType, file.FileName);
    }
}

/// <summary>Partner callbacks. Anonymous by nature: authenticity is the provider's signature, checked in the service.</summary>
[Tags("Shipping")]
[AllowAnonymous]
[Route("api/shipping/webhooks")]
public class ShipmentWebhooksController : ApiControllerBase
{
    private const int MaxBodyBytes = 256 * 1024;
    private readonly IShipmentTrackingService _tracking;

    public ShipmentWebhooksController(IShipmentTrackingService tracking)
    {
        _tracking = tracking;
    }

    [HttpPost("{providerCode}")]
    [RequestSizeLimit(MaxBodyBytes)]
    [EnableRateLimiting(RateLimitPolicies.ShippingWebhook)]
    public async Task<IActionResult> Receive(string providerCode, CancellationToken cancellationToken)
    {
        using var buffer = new MemoryStream();
        await Request.Body.CopyToAsync(buffer, cancellationToken);
        var headers = Request.Headers.ToDictionary(h => h.Key, h => h.Value.ToString(), StringComparer.OrdinalIgnoreCase);
        var result = await _tracking.HandleWebhookAsync(providerCode, headers, buffer.ToArray(), cancellationToken);
        return Ok(result);
    }
}
