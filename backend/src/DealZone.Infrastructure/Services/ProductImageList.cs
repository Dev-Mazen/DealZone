using System.Text.Json;
using DealZone.Application.Common.Exceptions;
using DealZone.Domain.Companies;
using DealZone.Domain.Exceptions;
using DealZone.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;

namespace DealZone.Infrastructure.Services;

/// <summary>
/// Product images are optional. <c>CatalogProduct.ImageUrlsJson</c> may only hold photos this supplier uploaded as
/// product images (their public path), at most <c>Uploads:ProductImage:MaxCount</c>. Anything else is refused, so the
/// field can't point at someone else's file or an outside address.
/// </summary>
internal static class ProductImageList
{
    internal const string PathPrefix = "/api/v1/company-photos/";

    internal static async Task<string?> NormalizeAsync(DealZoneDbContext db, string? json, Guid companyId, int max, CancellationToken cancellationToken)
    {
        if (string.IsNullOrWhiteSpace(json)) return null;

        string[]? urls;
        try { urls = JsonSerializer.Deserialize<string[]>(json); }
        catch (JsonException) { urls = null; }

        var ids = new List<Guid>();
        foreach (var url in urls ?? [])
        {
            if (url is null || !url.StartsWith(PathPrefix, StringComparison.Ordinal) ||
                !Guid.TryParse(url[PathPrefix.Length..], out var id))
            {
                urls = null;
                break;
            }
            ids.Add(id);
        }

        if (urls is null || ids.Count > max || ids.Distinct().Count() != ids.Count)
            throw Invalid();
        if (ids.Count == 0) return null;

        var owned = await db.CompanyPhotos.CountAsync(
            p => ids.Contains(p.Id) && p.CompanyId == companyId && p.Kind == CompanyPhotoKind.Product, cancellationToken);
        if (owned != ids.Count) throw Invalid();

        return JsonSerializer.Serialize(ids.Select(i => PathPrefix + i.ToString()));
    }

    private static ValidationException Invalid() =>
        new("ImageUrlsJson", "Product images are not valid.", ErrorCodes.PhotoProductImagesInvalid);
}
