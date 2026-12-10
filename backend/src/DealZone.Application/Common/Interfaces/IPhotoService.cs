using DealZone.Application.Photos;

namespace DealZone.Application.Common.Interfaces;

/// <summary>
/// Optional photos on RFQs, quotes, marketplace products and company profiles. Every photo is re-encoded on the
/// server before it is stored, which removes EXIF / GPS and any other metadata (Law 151/2020).
/// </summary>
public interface IPhotoService
{
    // RFQ photos: the buyer, suppliers who can see the RFQ, and admins.
    Task<IReadOnlyList<PhotoResponse>> ListRfqPhotosAsync(Guid rfqId, CancellationToken cancellationToken = default);
    Task<PhotoResponse> AddRfqPhotoAsync(Guid rfqId, Stream content, string fileName, long length, CancellationToken cancellationToken = default);
    Task<PhotoFile> GetRfqPhotoAsync(Guid rfqId, Guid photoId, CancellationToken cancellationToken = default);
    Task DeleteRfqPhotoAsync(Guid rfqId, Guid photoId, CancellationToken cancellationToken = default);

    // Quote photos: the supplier who made the quote, the RFQ's buyer, and admins.
    Task<IReadOnlyList<PhotoResponse>> ListOfferPhotosAsync(Guid offerId, CancellationToken cancellationToken = default);
    Task<PhotoResponse> AddOfferPhotoAsync(Guid offerId, Stream content, string fileName, long length, CancellationToken cancellationToken = default);
    Task<PhotoFile> GetOfferPhotoAsync(Guid offerId, Guid photoId, CancellationToken cancellationToken = default);
    Task DeleteOfferPhotoAsync(Guid offerId, Guid photoId, CancellationToken cancellationToken = default);

    // Company photos (logo, workshop, product images): public.
    Task<IReadOnlyList<PhotoResponse>> ListCompanyPhotosAsync(Guid companyId, CancellationToken cancellationToken = default);
    Task<PhotoFile> GetCompanyPhotoAsync(Guid photoId, CancellationToken cancellationToken = default);
    Task<PhotoResponse> AddMyCompanyPhotoAsync(string kind, Stream content, string fileName, long length, CancellationToken cancellationToken = default);
    Task DeleteMyCompanyPhotoAsync(Guid photoId, CancellationToken cancellationToken = default);
}
