using DealZone.Api.Options;
using DealZone.Application.Common.Interfaces;
using DealZone.Application.Photos;
using DealZone.Domain.Exceptions;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.AspNetCore.RateLimiting;
using ValidationException = DealZone.Application.Common.Exceptions.ValidationException;

namespace DealZone.Api.Controllers;

/// <summary>
/// Optional photos (JPG, PNG, WebP): RFQ photos (buyer, suppliers who can see the RFQ, admin), quote photos
/// (the supplier, the RFQ's buyer, admin) and public company / product photos. Access is checked in the service.
/// </summary>
[Tags("Photos")]
[Authorize]
public class PhotosController : ApiControllerBase
{
    // 5 MB image + form fields. The service enforces the configured limit again.
    private const long MaxRequestBytes = 6 * 1024 * 1024;

    private readonly IPhotoService _photos;

    public PhotosController(IPhotoService photos) => _photos = photos;

    private IActionResult Image(PhotoFile file, bool isPublic)
    {
        Response.Headers["X-Content-Type-Options"] = "nosniff";
        Response.Headers.CacheControl = isPublic ? "public, max-age=86400" : "private, no-store";
        return File(file.Content, file.ContentType);
    }

    private static async Task<(MemoryStream Stream, string Name, long Length)> ReadAsync(IFormFile? file, CancellationToken ct)
    {
        if (file is null || file.Length == 0)
            throw new ValidationException("File", "A photo is required.", ErrorCodes.PhotoFileRequired);
        var copy = new MemoryStream();
        await using var source = file.OpenReadStream();
        await source.CopyToAsync(copy, ct);
        copy.Position = 0;
        return (copy, file.FileName, file.Length);
    }

    // ----- RFQ ------------------------------------------------------------

    [HttpGet("/api/v1/rfqs/{rfqId:guid}/photos")]
    public async Task<IActionResult> ListRfq(Guid rfqId, CancellationToken ct) => Ok(await _photos.ListRfqPhotosAsync(rfqId, ct));

    [HttpGet("/api/v1/rfqs/{rfqId:guid}/photos/{photoId:guid}")]
    public async Task<IActionResult> GetRfq(Guid rfqId, Guid photoId, CancellationToken ct) =>
        Image(await _photos.GetRfqPhotoAsync(rfqId, photoId, ct), false);

    [HttpPost("/api/v1/rfqs/{rfqId:guid}/photos")]
    [EnableRateLimiting(RateLimitPolicies.Upload)]
    [Consumes("multipart/form-data")]
    [RequestSizeLimit(MaxRequestBytes)]
    [RequestFormLimits(MultipartBodyLengthLimit = MaxRequestBytes)]
    public async Task<IActionResult> AddRfq(Guid rfqId, IFormFile? file, CancellationToken ct)
    {
        var (stream, name, length) = await ReadAsync(file, ct);
        await using var _ = stream;
        return Ok(await _photos.AddRfqPhotoAsync(rfqId, stream, name, length, ct));
    }

    [HttpDelete("/api/v1/rfqs/{rfqId:guid}/photos/{photoId:guid}")]
    public async Task<IActionResult> DeleteRfq(Guid rfqId, Guid photoId, CancellationToken ct)
    {
        await _photos.DeleteRfqPhotoAsync(rfqId, photoId, ct);
        return NoContent();
    }

    // ----- Quote ----------------------------------------------------------

    [HttpGet("/api/v1/offers/{offerId:guid}/photos")]
    public async Task<IActionResult> ListOffer(Guid offerId, CancellationToken ct) => Ok(await _photos.ListOfferPhotosAsync(offerId, ct));

    [HttpGet("/api/v1/offers/{offerId:guid}/photos/{photoId:guid}")]
    public async Task<IActionResult> GetOffer(Guid offerId, Guid photoId, CancellationToken ct) =>
        Image(await _photos.GetOfferPhotoAsync(offerId, photoId, ct), false);

    [HttpPost("/api/v1/offers/{offerId:guid}/photos")]
    [EnableRateLimiting(RateLimitPolicies.Upload)]
    [Consumes("multipart/form-data")]
    [RequestSizeLimit(MaxRequestBytes)]
    [RequestFormLimits(MultipartBodyLengthLimit = MaxRequestBytes)]
    public async Task<IActionResult> AddOffer(Guid offerId, IFormFile? file, CancellationToken ct)
    {
        var (stream, name, length) = await ReadAsync(file, ct);
        await using var _ = stream;
        return Ok(await _photos.AddOfferPhotoAsync(offerId, stream, name, length, ct));
    }

    [HttpDelete("/api/v1/offers/{offerId:guid}/photos/{photoId:guid}")]
    public async Task<IActionResult> DeleteOffer(Guid offerId, Guid photoId, CancellationToken ct)
    {
        await _photos.DeleteOfferPhotoAsync(offerId, photoId, ct);
        return NoContent();
    }

    // ----- Company logo, workshop and product images (public) -------------

    /// <summary>Logo and workshop photos of a company, for its public profile.</summary>
    [AllowAnonymous]
    [HttpGet("/api/v1/companies/{companyId:guid}/photos")]
    public async Task<IActionResult> ListCompany(Guid companyId, CancellationToken ct) => Ok(await _photos.ListCompanyPhotosAsync(companyId, ct));

    [AllowAnonymous]
    [HttpGet("/api/v1/company-photos/{photoId:guid}")]
    public async Task<IActionResult> GetCompany(Guid photoId, CancellationToken ct) =>
        Image(await _photos.GetCompanyPhotoAsync(photoId, ct), true);

    /// <summary>Supplier uploads a logo (replaces the old one), a workshop photo or a product image (<c>kind</c> = Logo | Workshop | Product).</summary>
    [HttpPost("/api/v1/companies/me/photos")]
    [Authorize(Policy = "SupplierCompany")]
    [EnableRateLimiting(RateLimitPolicies.Upload)]
    [Consumes("multipart/form-data")]
    [RequestSizeLimit(MaxRequestBytes)]
    [RequestFormLimits(MultipartBodyLengthLimit = MaxRequestBytes)]
    public async Task<IActionResult> AddMine([FromForm] string kind, IFormFile? file, CancellationToken ct)
    {
        var (stream, name, length) = await ReadAsync(file, ct);
        await using var _ = stream;
        return Ok(await _photos.AddMyCompanyPhotoAsync(kind, stream, name, length, ct));
    }

    [HttpDelete("/api/v1/companies/me/photos/{photoId:guid}")]
    [Authorize(Policy = "SupplierCompany")]
    public async Task<IActionResult> DeleteMine(Guid photoId, CancellationToken ct)
    {
        await _photos.DeleteMyCompanyPhotoAsync(photoId, ct);
        return NoContent();
    }
}
