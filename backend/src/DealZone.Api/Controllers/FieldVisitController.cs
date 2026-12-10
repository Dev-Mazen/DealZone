using DealZone.Api.Options;
using Microsoft.AspNetCore.RateLimiting;
using DealZone.Application.Common.Exceptions;
using DealZone.Application.Common.Interfaces;
using DealZone.Application.Companies.DTOs;
using DealZone.Domain.Exceptions;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace DealZone.Api.Controllers;

/// <summary>
/// Item 14, level 2 verification: the admin's field visit to a supplier (6-point checklist).
/// Route: /api/v1/admin/verification/{companyId}/field-visit
/// </summary>
[Tags("Admin Verification")]
[Authorize(Policy = "SystemAdmin")]
[Route("api/v1/admin/verification/{companyId:guid}/field-visit")]
public class FieldVisitController : ApiControllerBase
{
    // The photo itself is limited by the service; this only caps the request (photo + multipart overhead).
    private const long MaxRequestBytes = 6 * 1024 * 1024;
    private readonly IFieldVerificationService _visits;

    public FieldVisitController(IFieldVerificationService visits) => _visits = visits;

    /// <summary>The open visit, else the latest completed one (204 when none).</summary>
    [HttpGet]
    public async Task<IActionResult> Get(Guid companyId, CancellationToken cancellationToken)
    {
        var visit = await _visits.GetAsync(companyId, cancellationToken);
        return visit is null ? NoContent() : Ok(visit);
    }

    /// <summary>Record one checklist point (with the date and the admin's name).</summary>
    [HttpPost("checks")]
    public async Task<IActionResult> RecordCheck(Guid companyId, [FromBody] RecordFieldVisitCheckRequest request, CancellationToken cancellationToken) =>
        Ok(await _visits.RecordCheckAsync(companyId, request, cancellationToken));

    /// <summary>Upload the shop photo (JPG or PNG, max 5 MB).</summary>
    [HttpPost("photo")]
    [EnableRateLimiting(RateLimitPolicies.Upload)]
    [Consumes("multipart/form-data")]
    [RequestSizeLimit(MaxRequestBytes)]
    [RequestFormLimits(MultipartBodyLengthLimit = MaxRequestBytes)]
    public async Task<IActionResult> UploadPhoto(Guid companyId, IFormFile? file, CancellationToken cancellationToken)
    {
        if (file is null || file.Length == 0)
            throw new ValidationException("File", "Upload the shop photo.", ErrorCodes.FieldVisitPhotoRequired);
        await using var stream = file.OpenReadStream();
        return Ok(await _visits.UploadPhotoAsync(companyId, stream, file.FileName, file.Length, cancellationToken));
    }

    /// <summary>The shop photo, for the admin only.</summary>
    [HttpGet("photo")]
    public async Task<IActionResult> GetPhoto(Guid companyId, CancellationToken cancellationToken)
    {
        var photo = await _visits.GetPhotoAsync(companyId, cancellationToken);
        return photo is null ? NotFound() : File(photo.Value.Content, photo.Value.ContentType);
    }

    /// <summary>All 6 points passed → the supplier is approved at level 2 (FieldVerified).</summary>
    [HttpPost("complete")]
    public async Task<IActionResult> Complete(Guid companyId, CancellationToken cancellationToken) =>
        Ok(await _visits.CompleteAsync(companyId, cancellationToken));
}
