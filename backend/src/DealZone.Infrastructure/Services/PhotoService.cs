using DealZone.Application.Common.Exceptions;
using DealZone.Application.Common.Interfaces;
using DealZone.Application.Photos;
using DealZone.Domain.Common;
using DealZone.Domain.Companies;
using DealZone.Domain.Exceptions;
using DealZone.Domain.Offers;
using DealZone.Domain.Rfqs;
using DealZone.Infrastructure.Persistence;
using DealZone.Infrastructure.Persistence.Extensions;
using Microsoft.EntityFrameworkCore;

namespace DealZone.Infrastructure.Services;

/// <inheritdoc cref="IPhotoService"/>
public class PhotoService : IPhotoService
{
    private const string RfqFolder = "rfq-photos";
    private const string OfferFolder = "offer-photos";
    private const string CompanyFolder = "company-photos";

    /// <summary>Unattached product images are not deleted when a product drops them; this caps how many a company can pile up.</summary>
    private const int ProductImageSpareFactor = 20;

    private readonly DealZoneDbContext _db;
    private readonly ICurrentUser _currentUser;
    private readonly IFileStorageService _storage;
    private readonly IUploadValidator _uploads;

    public PhotoService(DealZoneDbContext db, ICurrentUser currentUser, IFileStorageService storage, IUploadValidator uploads)
    {
        _db = db;
        _currentUser = currentUser;
        _storage = storage;
        _uploads = uploads;
    }

    // ---------------------------------------------------------------------
    // RFQ photos
    // ---------------------------------------------------------------------

    public async Task<IReadOnlyList<PhotoResponse>> ListRfqPhotosAsync(Guid rfqId, CancellationToken ct = default)
    {
        await RequireRfqReaderAsync(rfqId, ct);
        return await _db.RfqAttachments.AsNoTracking()
            .Where(a => a.RfqId == rfqId)
            .OrderBy(a => a.SortOrder).ThenBy(a => a.CreatedAtUtc)
            .Select(a => new PhotoResponse(a.Id, a.ContentType, a.SizeBytes, a.SortOrder, null))
            .ToListAsync(ct);
    }

    public async Task<PhotoResponse> AddRfqPhotoAsync(Guid rfqId, Stream content, string fileName, long length, CancellationToken ct = default)
    {
        var rfq = await RequireRfqOwnerAsync(rfqId, ct);
        if (rfq.Status is not (RfqStatus.Draft or RfqStatus.Published))
            throw new ConflictException("Photos can only be changed while the RFQ is open.").WithCode(ErrorCodes.PhotoNotAllowedNow);

        var count = await _db.RfqAttachments.CountAsync(a => a.RfqId == rfqId, ct);
        if (count >= _uploads.MaxCount(UploadKind.RfqPhoto))
            throw new ValidationException("File", "The photo limit for this RFQ was reached.", ErrorCodes.PhotoLimit);

        var (key, contentType, size) = await StoreAsync(UploadKind.RfqPhoto, rfq.BuyerCompanyId, RfqFolder, content, fileName, length, ct);
        var photo = new RfqAttachment { RfqId = rfqId, StorageKey = key, ContentType = contentType, SizeBytes = size, SortOrder = count };
        _db.RfqAttachments.Add(photo);
        await _db.SaveChangesAsync(ct);
        return new PhotoResponse(photo.Id, contentType, size, photo.SortOrder);
    }

    public async Task<PhotoFile> GetRfqPhotoAsync(Guid rfqId, Guid photoId, CancellationToken ct = default)
    {
        await RequireRfqReaderAsync(rfqId, ct);
        var photo = await _db.RfqAttachments.AsNoTracking().FirstOrDefaultAsync(a => a.Id == photoId && a.RfqId == rfqId, ct)
            ?? throw new NotFoundException("The photo was not found.");
        return await OpenAsync(photo.StorageKey, photo.ContentType, ct);
    }

    public async Task DeleteRfqPhotoAsync(Guid rfqId, Guid photoId, CancellationToken ct = default)
    {
        var rfq = await RequireRfqOwnerAsync(rfqId, ct);
        if (rfq.Status is not (RfqStatus.Draft or RfqStatus.Published))
            throw new ConflictException("Photos can only be changed while the RFQ is open.").WithCode(ErrorCodes.PhotoNotAllowedNow);
        var photo = await _db.RfqAttachments.FirstOrDefaultAsync(a => a.Id == photoId && a.RfqId == rfqId, ct)
            ?? throw new NotFoundException("The photo was not found.");
        _db.RfqAttachments.Remove(photo);
        await _db.SaveChangesAsync(ct);
        await _storage.DeleteAsync(photo.StorageKey, ct);
    }

    // ---------------------------------------------------------------------
    // Quote photos
    // ---------------------------------------------------------------------

    public async Task<IReadOnlyList<PhotoResponse>> ListOfferPhotosAsync(Guid offerId, CancellationToken ct = default)
    {
        await RequireOfferReaderAsync(offerId, ct);
        return await _db.OfferAttachments.AsNoTracking()
            .Where(a => a.OfferId == offerId)
            .OrderBy(a => a.SortOrder).ThenBy(a => a.CreatedAtUtc)
            .Select(a => new PhotoResponse(a.Id, a.ContentType, a.SizeBytes, a.SortOrder, null))
            .ToListAsync(ct);
    }

    public async Task<PhotoResponse> AddOfferPhotoAsync(Guid offerId, Stream content, string fileName, long length, CancellationToken ct = default)
    {
        var offer = await RequireOfferSupplierAsync(offerId, ct);
        if (offer.Status is not (OfferStatus.Submitted or OfferStatus.UnderReview))
            throw new ConflictException("Photos can only be changed while the quote is open.").WithCode(ErrorCodes.PhotoNotAllowedNow);

        var count = await _db.OfferAttachments.CountAsync(a => a.OfferId == offerId, ct);
        if (count >= _uploads.MaxCount(UploadKind.OfferPhoto))
            throw new ValidationException("File", "The photo limit for this quote was reached.", ErrorCodes.PhotoLimit);

        var (key, contentType, size) = await StoreAsync(UploadKind.OfferPhoto, offer.SupplierCompanyId, OfferFolder, content, fileName, length, ct);
        var photo = new OfferAttachment { OfferId = offerId, StorageKey = key, ContentType = contentType, SizeBytes = size, SortOrder = count };
        _db.OfferAttachments.Add(photo);
        await _db.SaveChangesAsync(ct);
        return new PhotoResponse(photo.Id, contentType, size, photo.SortOrder);
    }

    public async Task<PhotoFile> GetOfferPhotoAsync(Guid offerId, Guid photoId, CancellationToken ct = default)
    {
        await RequireOfferReaderAsync(offerId, ct);
        var photo = await _db.OfferAttachments.AsNoTracking().FirstOrDefaultAsync(a => a.Id == photoId && a.OfferId == offerId, ct)
            ?? throw new NotFoundException("The photo was not found.");
        return await OpenAsync(photo.StorageKey, photo.ContentType, ct);
    }

    public async Task DeleteOfferPhotoAsync(Guid offerId, Guid photoId, CancellationToken ct = default)
    {
        var offer = await RequireOfferSupplierAsync(offerId, ct);
        if (offer.Status is not (OfferStatus.Submitted or OfferStatus.UnderReview))
            throw new ConflictException("Photos can only be changed while the quote is open.").WithCode(ErrorCodes.PhotoNotAllowedNow);
        var photo = await _db.OfferAttachments.FirstOrDefaultAsync(a => a.Id == photoId && a.OfferId == offerId, ct)
            ?? throw new NotFoundException("The photo was not found.");
        _db.OfferAttachments.Remove(photo);
        await _db.SaveChangesAsync(ct);
        // A revision shares the stored file with the quote it replaced: keep the file while another quote still shows it.
        if (!await _db.OfferAttachments.AnyAsync(a => a.StorageKey == photo.StorageKey, ct))
            await _storage.DeleteAsync(photo.StorageKey, ct);
    }

    // ---------------------------------------------------------------------
    // Company photos (public)
    // ---------------------------------------------------------------------

    public async Task<IReadOnlyList<PhotoResponse>> ListCompanyPhotosAsync(Guid companyId, CancellationToken ct = default)
    {
        // Product images are listed by their product, not here.
        return await _db.CompanyPhotos.AsNoTracking()
            .Where(p => p.CompanyId == companyId && p.Kind != CompanyPhotoKind.Product
                        && p.Company!.IsActive && !p.Company.IsDeleted)
            .OrderBy(p => p.Kind).ThenBy(p => p.SortOrder).ThenBy(p => p.CreatedAtUtc)
            .Select(p => new PhotoResponse(p.Id, p.ContentType, p.SizeBytes, p.SortOrder, p.Kind.ToString()))
            .ToListAsync(ct);
    }

    public async Task<PhotoFile> GetCompanyPhotoAsync(Guid photoId, CancellationToken ct = default)
    {
        var photo = await _db.CompanyPhotos.AsNoTracking()
            .Where(p => p.Id == photoId && p.Company!.IsActive && !p.Company.IsDeleted)
            .FirstOrDefaultAsync(ct)
            ?? throw new NotFoundException("The photo was not found.");
        return await OpenAsync(photo.StorageKey, photo.ContentType, ct);
    }

    public async Task<PhotoResponse> AddMyCompanyPhotoAsync(string kind, Stream content, string fileName, long length, CancellationToken ct = default)
    {
        if (!Enum.TryParse<CompanyPhotoKind>(kind, ignoreCase: true, out var parsed) || !Enum.IsDefined(parsed))
            throw new ValidationException("Kind", "Unknown photo kind.", ErrorCodes.PhotoFileType);

        var company = await RequireSupplierCompanyAsync(ct);
        var uploadKind = parsed == CompanyPhotoKind.Product ? UploadKind.ProductImage : UploadKind.CompanyPhoto;
        var existing = await _db.CompanyPhotos.Where(p => p.CompanyId == company.Id && p.Kind == parsed).ToListAsync(ct);

        // A new logo replaces the old one; the other kinds have a limit.
        if (parsed != CompanyPhotoKind.Logo)
        {
            var limit = _uploads.MaxCount(uploadKind) * (parsed == CompanyPhotoKind.Product ? ProductImageSpareFactor : 1);
            if (existing.Count >= limit)
                throw new ValidationException("File", "The photo limit was reached.", ErrorCodes.PhotoLimit);
        }

        var (key, contentType, size) = await StoreAsync(uploadKind, company.Id, CompanyFolder, content, fileName, length, ct);
        var photo = new CompanyPhoto
        {
            CompanyId = company.Id, Kind = parsed, StorageKey = key, ContentType = contentType, SizeBytes = size,
            SortOrder = parsed == CompanyPhotoKind.Logo ? 0 : existing.Count,
        };
        _db.CompanyPhotos.Add(photo);
        var replaced = parsed == CompanyPhotoKind.Logo ? existing : [];
        _db.CompanyPhotos.RemoveRange(replaced);
        await _db.SaveChangesAsync(ct);
        foreach (var old in replaced) await _storage.DeleteAsync(old.StorageKey, ct);
        return new PhotoResponse(photo.Id, contentType, size, photo.SortOrder, parsed.ToString());
    }

    public async Task DeleteMyCompanyPhotoAsync(Guid photoId, CancellationToken ct = default)
    {
        var company = await RequireSupplierCompanyAsync(ct);
        var photo = await _db.CompanyPhotos.FirstOrDefaultAsync(p => p.Id == photoId && p.CompanyId == company.Id, ct)
            ?? throw new NotFoundException("The photo was not found.");
        _db.CompanyPhotos.Remove(photo);
        await _db.SaveChangesAsync(ct);
        await _storage.DeleteAsync(photo.StorageKey, ct);
    }

    // ---------------------------------------------------------------------
    // Access rules
    // ---------------------------------------------------------------------

    /// <summary>Buyer owner, admin, or a supplier who can see the RFQ (the same rule as the RFQ page: published and public or targeted at them), or who already quoted or has an order on it.</summary>
    private async Task<Rfq> RequireRfqReaderAsync(Guid rfqId, CancellationToken ct)
    {
        var rfq = await _db.Rfqs.AsNoTracking().FirstOrDefaultAsync(r => r.Id == rfqId, ct)
            ?? throw new NotFoundException($"RFQ {rfqId} was not found.");
        if (_currentUser.IsSystemAdmin) return rfq;

        var company = await RequireCompanyAsync(ct);
        if (rfq.BuyerCompanyId == company.Id) return rfq;
        if (!company.HasSupplierCapability()) throw new NotFoundException($"RFQ {rfqId} was not found.");

        var involved =
            await _db.Offers.AnyAsync(o => o.RfqId == rfqId && o.SupplierCompanyId == company.Id, ct) ||
            await _db.Deals.AnyAsync(d => d.RfqId == rfqId && d.SupplierCompanyId == company.Id, ct);
        var visible = rfq.Status == RfqStatus.Published && !rfq.IsDeleted &&
                      (rfq.TargetSupplierCompanyId == null || rfq.TargetSupplierCompanyId == company.Id);
        if (!involved && !visible) throw new NotFoundException($"RFQ {rfqId} was not found.");
        return rfq;
    }

    private async Task<Rfq> RequireRfqOwnerAsync(Guid rfqId, CancellationToken ct)
    {
        var company = await RequireCompanyAsync(ct);
        var rfq = await _db.Rfqs.FirstOrDefaultAsync(r => r.Id == rfqId, ct);
        if (rfq is null || rfq.BuyerCompanyId != company.Id)
            throw new NotFoundException($"RFQ {rfqId} was not found.");
        company.AssertCanOperateAsBuyer();
        return rfq;
    }

    private async Task<Offer> RequireOfferReaderAsync(Guid offerId, CancellationToken ct)
    {
        var offer = await _db.Offers.AsNoTracking().Include(o => o.Rfq).FirstOrDefaultAsync(o => o.Id == offerId, ct)
            ?? throw new NotFoundException($"Offer {offerId} was not found.");
        if (_currentUser.IsSystemAdmin) return offer;

        var company = await RequireCompanyAsync(ct);
        if (offer.SupplierCompanyId == company.Id || offer.Rfq!.BuyerCompanyId == company.Id) return offer;
        throw new NotFoundException($"Offer {offerId} was not found.");
    }

    private async Task<Offer> RequireOfferSupplierAsync(Guid offerId, CancellationToken ct)
    {
        var company = await RequireCompanyAsync(ct);
        var offer = await _db.Offers.FirstOrDefaultAsync(o => o.Id == offerId, ct);
        if (offer is null || offer.SupplierCompanyId != company.Id)
            throw new NotFoundException($"Offer {offerId} was not found.");
        company.AssertCanOperateAsSupplier();
        return offer;
    }

    private async Task<Company> RequireSupplierCompanyAsync(CancellationToken ct)
    {
        var company = await RequireCompanyAsync(ct);
        company.AssertCanOperateAsSupplier();
        return company;
    }

    private async Task<Company> RequireCompanyAsync(CancellationToken ct)
    {
        var userId = _currentUser.Id ?? throw new UnauthorizedException("User is not authenticated.");
        var member = await _db.CompanyMembers.Include(m => m.Company)
            .FirstOrDefaultAsync(m => m.UserId == userId && m.IsActive, ct)
            ?? throw new UnauthorizedException("No active company membership found for the current user.");
        if (member.Company is null || !member.Company.CanPerformCommercialActivities)
            throw new ForbiddenException("Only verified and approved companies are authorized to perform commercial marketplace activities.").WithCode(ErrorCodes.CompanyNotApproved);
        return member.Company;
    }

    // ---------------------------------------------------------------------
    // Files
    // ---------------------------------------------------------------------

    /// <summary>Checks the upload, re-encodes it (dropping EXIF / GPS) and stores the clean file.</summary>
    private async Task<(string Key, string ContentType, long Size)> StoreAsync(
        UploadKind kind, Guid ownerCompanyId, string folder, Stream content, string fileName, long length, CancellationToken ct)
    {
        var (extension, contentType) = _uploads.ValidateImage(kind, content, fileName, length);
        var clean = PhotoImage.Sanitize(content, contentType);
        await using var cleanStream = new MemoryStream(clean);
        var key = await _storage.StoreAsync(ownerCompanyId, folder, extension, cleanStream, ct);
        return (key, contentType, clean.Length);
    }

    private async Task<PhotoFile> OpenAsync(string storageKey, string contentType, CancellationToken ct)
    {
        try
        {
            return new PhotoFile(await _storage.RetrieveAsync(storageKey, ct), contentType);
        }
        catch (FileNotFoundException)
        {
            throw new NotFoundException("The photo file is missing from storage.");
        }
    }
}
