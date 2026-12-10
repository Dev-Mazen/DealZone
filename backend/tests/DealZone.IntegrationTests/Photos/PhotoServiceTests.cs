using DealZone.Application.Common.Exceptions;
using DealZone.Application.Common.Interfaces;
using DealZone.Domain.Companies;
using DealZone.Domain.Exceptions;
using DealZone.Domain.Identity;
using DealZone.Domain.Offers;
using DealZone.Domain.Rfqs;
using DealZone.Infrastructure.Options;
using DealZone.Infrastructure.Persistence;
using DealZone.Infrastructure.Services;
using DealZone.IntegrationTests.Privacy;
using Microsoft.Extensions.Options;
using SkiaSharp;
using Xunit;

namespace DealZone.IntegrationTests.Photos;

/// <summary>
/// Optional photos (RFQ, quote, company/product): who can see or change them, type and size rules with coded errors,
/// and EXIF / GPS metadata removed before storing. Runs on the EF InMemory provider (no SQL Server).
/// </summary>
public class PhotoServiceTests
{
    private readonly DealZoneDbContext _db = TestServiceKit.NewContext();
    private readonly FakeCurrentUser _user = new();
    private readonly MemoryStorage _storage = new();
    private readonly Company _buyer, _otherBuyer, _supplier, _otherSupplier;
    private readonly Guid _buyerUser = Guid.NewGuid(), _otherBuyerUser = Guid.NewGuid(), _supplierUser = Guid.NewGuid(), _otherSupplierUser = Guid.NewGuid();
    private readonly Rfq _rfq;
    private readonly Offer _offer;

    public PhotoServiceTests()
    {
        _buyer = NewCompany("Buyer", CompanyType.Buyer, _buyerUser);
        _otherBuyer = NewCompany("Other Buyer", CompanyType.Buyer, _otherBuyerUser);
        _supplier = NewCompany("Supplier", CompanyType.Supplier, _supplierUser);
        _otherSupplier = NewCompany("Other Supplier", CompanyType.Supplier, _otherSupplierUser);
        _rfq = new Rfq { Id = Guid.NewGuid(), RfqNumber = "RFQ-1", BuyerCompanyId = _buyer.Id, Status = RfqStatus.Published, Title = "Fabric" };
        _offer = new Offer { Id = Guid.NewGuid(), OfferNumber = "OFF-1", RfqId = _rfq.Id, SupplierCompanyId = _supplier.Id, Status = OfferStatus.Submitted };
        _db.AddRange(_rfq, _offer);
        _db.SaveChanges();
    }

    private Company NewCompany(string name, CompanyType type, Guid userId)
    {
        _db.Users.Add(new User { Id = userId, Email = $"{name.Replace(' ', '.')}@test.local", FullName = name });
        var c = new Company
        {
            Id = Guid.NewGuid(), LegalName = name, TradeName = name, CompanyType = type, Governorate = "Cairo", City = "Nasr City",
            VerificationStatus = CompanyVerificationStatus.Approved, PrimaryContactUserId = userId,
        };
        _db.Companies.Add(c);
        _db.CompanyMembers.Add(new CompanyMember { Id = Guid.NewGuid(), CompanyId = c.Id, UserId = userId, Role = CompanyRole.Owner, IsActive = true });
        return c;
    }

    private PhotoService Service(UploadSettings? settings = null) =>
        new(_db, _user, _storage, new UploadValidator(Options.Create(settings ?? new UploadSettings())));

    private void As(Guid userId, Company? company) { _user.Id = userId; _user.CompanyId = company?.Id; _user.IsSystemAdmin = false; }
    private void AsAdmin() { _user.Id = Guid.NewGuid(); _user.CompanyId = null; _user.IsSystemAdmin = true; }

    // ---------- test images ----------

    private static byte[] Image(SKEncodedImageFormat format, int width = 40, int height = 20)
    {
        using var bitmap = new SKBitmap(width, height);
        bitmap.Erase(SKColors.SteelBlue);
        using var data = bitmap.Encode(format, 90);
        return data.ToArray();
    }

    private static MemoryStream Stream(byte[] bytes) => new(bytes);

    /// <summary>A JPEG with an EXIF block carrying a GPS-looking tag, a camera make and the given orientation.</summary>
    private static byte[] JpegWithExif(int orientation, int width = 40, int height = 20)
    {
        var jpeg = Image(SKEncodedImageFormat.Jpeg, width, height);
        var tiff = new List<byte> { 0x4D, 0x4D, 0, 0x2A, 0, 0, 0, 8, 0, 1, 0x01, 0x12, 0, 3, 0, 0, 0, 1, 0, (byte)orientation, 0, 0, 0, 0, 0, 0 };
        tiff.AddRange("GPSLatitude=30.0444N;Make=SecretCam"u8.ToArray());
        var payload = "Exif\0\0"u8.ToArray().Concat(tiff).ToArray();
        var segment = new List<byte> { 0xFF, 0xE1, (byte)((payload.Length + 2) >> 8), (byte)((payload.Length + 2) & 0xFF) };
        segment.AddRange(payload);
        return jpeg.Take(2).Concat(segment).Concat(jpeg.Skip(2)).ToArray();
    }

    private static string CodeOf(Exception? ex) => Assert.IsType<ValidationException>(ex).ErrorCodes.Values.SelectMany(c => c).Single();

    private async Task<string> CodeOfAsync(Func<Task> act) => CodeOf(await Record.ExceptionAsync(act));

    // ---------- RFQ photos: who can see ----------

    [Fact]
    public async Task RfqPhoto_BuyerAdds_AndBuyerTargetedSupplierAndAdminCanRead()
    {
        As(_buyerUser, _buyer);
        var added = await Service().AddRfqPhotoAsync(_rfq.Id, Stream(Image(SKEncodedImageFormat.Jpeg)), "fabric.jpg", 100);
        Assert.Equal("image/jpeg", added.ContentType);

        Assert.Single(await Service().ListRfqPhotosAsync(_rfq.Id));
        As(_supplierUser, _supplier);
        Assert.Single(await Service().ListRfqPhotosAsync(_rfq.Id));
        await using (var file = (await Service().GetRfqPhotoAsync(_rfq.Id, added.Id)).Content) Assert.True(file.CanRead);
        AsAdmin();
        Assert.Single(await Service().ListRfqPhotosAsync(_rfq.Id));
    }

    [Fact]
    public async Task RfqPhoto_SupplierWhoCannotSeeTheRfq_GetsNotFound()
    {
        As(_buyerUser, _buyer);
        var added = await Service().AddRfqPhotoAsync(_rfq.Id, Stream(Image(SKEncodedImageFormat.Png)), "a.png", 100);

        _rfq.TargetSupplierCompanyId = _supplier.Id; // targeted at someone else
        await _db.SaveChangesAsync();
        As(_otherSupplierUser, _otherSupplier);
        await Assert.ThrowsAsync<NotFoundException>(() => Service().ListRfqPhotosAsync(_rfq.Id));
        await Assert.ThrowsAsync<NotFoundException>(() => Service().GetRfqPhotoAsync(_rfq.Id, added.Id));
        As(_supplierUser, _supplier);
        Assert.Single(await Service().ListRfqPhotosAsync(_rfq.Id));
    }

    [Fact]
    public async Task RfqPhoto_DraftRfq_IsNotVisibleToSuppliers_AndOtherBuyersNeverSeeIt()
    {
        As(_buyerUser, _buyer);
        var added = await Service().AddRfqPhotoAsync(_rfq.Id, Stream(Image(SKEncodedImageFormat.Jpeg)), "a.jpg", 100);

        As(_otherBuyerUser, _otherBuyer);
        await Assert.ThrowsAsync<NotFoundException>(() => Service().GetRfqPhotoAsync(_rfq.Id, added.Id));

        _rfq.Status = RfqStatus.Draft;
        await _db.SaveChangesAsync();
        As(_otherSupplierUser, _otherSupplier);
        await Assert.ThrowsAsync<NotFoundException>(() => Service().ListRfqPhotosAsync(_rfq.Id));
    }

    [Fact]
    public async Task RfqPhoto_OnlyTheOwnerBuyerCanAddOrRemove()
    {
        As(_buyerUser, _buyer);
        var added = await Service().AddRfqPhotoAsync(_rfq.Id, Stream(Image(SKEncodedImageFormat.Jpeg)), "a.jpg", 100);

        As(_supplierUser, _supplier);
        await Assert.ThrowsAsync<NotFoundException>(() => Service().AddRfqPhotoAsync(_rfq.Id, Stream(Image(SKEncodedImageFormat.Jpeg)), "a.jpg", 100));
        await Assert.ThrowsAsync<NotFoundException>(() => Service().DeleteRfqPhotoAsync(_rfq.Id, added.Id));

        As(_buyerUser, _buyer);
        await Service().DeleteRfqPhotoAsync(_rfq.Id, added.Id);
        Assert.Empty(await Service().ListRfqPhotosAsync(_rfq.Id));
    }

    [Fact]
    public async Task RfqPhoto_FiveAllowed_SixthIsRefused_AndZeroPhotosIsFine()
    {
        As(_buyerUser, _buyer);
        Assert.Empty(await Service().ListRfqPhotosAsync(_rfq.Id));
        for (var i = 0; i < 5; i++)
            await Service().AddRfqPhotoAsync(_rfq.Id, Stream(Image(SKEncodedImageFormat.Jpeg)), "a.jpg", 100);
        Assert.Equal(ErrorCodes.PhotoLimit,
            await CodeOfAsync(() => Service().AddRfqPhotoAsync(_rfq.Id, Stream(Image(SKEncodedImageFormat.Jpeg)), "a.jpg", 100)));
    }

    // ---------- Quote photos ----------

    [Fact]
    public async Task OfferPhoto_SupplierBuyerAndAdminCanRead_OthersCannot()
    {
        As(_supplierUser, _supplier);
        var added = await Service().AddOfferPhotoAsync(_offer.Id, Stream(Image(SKEncodedImageFormat.Webp)), "sample.webp", 100);
        Assert.Equal("image/webp", added.ContentType);

        As(_buyerUser, _buyer);
        Assert.Single(await Service().ListOfferPhotosAsync(_offer.Id));
        AsAdmin();
        Assert.Single(await Service().ListOfferPhotosAsync(_offer.Id));

        As(_otherBuyerUser, _otherBuyer);
        await Assert.ThrowsAsync<NotFoundException>(() => Service().ListOfferPhotosAsync(_offer.Id));
        await Assert.ThrowsAsync<NotFoundException>(() => Service().GetOfferPhotoAsync(_offer.Id, added.Id));
        As(_otherSupplierUser, _otherSupplier);
        await Assert.ThrowsAsync<NotFoundException>(() => Service().GetOfferPhotoAsync(_offer.Id, added.Id));
    }

    [Fact]
    public async Task OfferPhoto_BuyerCannotAdd_AndPhotosAreLockedOnceTheQuoteIsClosed()
    {
        As(_buyerUser, _buyer);
        await Assert.ThrowsAsync<NotFoundException>(() => Service().AddOfferPhotoAsync(_offer.Id, Stream(Image(SKEncodedImageFormat.Jpeg)), "a.jpg", 100));

        As(_supplierUser, _supplier);
        _offer.Status = OfferStatus.Withdrawn;
        await _db.SaveChangesAsync();
        await Assert.ThrowsAsync<ConflictException>(() => Service().AddOfferPhotoAsync(_offer.Id, Stream(Image(SKEncodedImageFormat.Jpeg)), "a.jpg", 100));
    }

    // ---------- type and size ----------

    [Fact]
    public async Task Upload_RejectsWrongTypeTooBigAndEmpty_WithCodes()
    {
        As(_buyerUser, _buyer);
        var gif = new byte[] { 0x47, 0x49, 0x46, 0x38, 0x39, 0x61, 1, 0, 1, 0, 0, 0, 0 };
        var pdf = new byte[] { 0x25, 0x50, 0x44, 0x46, 0x2D, 1, 2, 3 };
        var jpeg = Image(SKEncodedImageFormat.Jpeg);

        Assert.Equal(ErrorCodes.PhotoFileType, await CodeOfAsync(() => Service().AddRfqPhotoAsync(_rfq.Id, Stream(gif), "a.gif", gif.Length)));
        Assert.Equal(ErrorCodes.PhotoFileType, await CodeOfAsync(() => Service().AddRfqPhotoAsync(_rfq.Id, Stream(pdf), "a.pdf", pdf.Length)));
        Assert.Equal(ErrorCodes.PhotoFileType, await CodeOfAsync(() => Service().AddRfqPhotoAsync(_rfq.Id, Stream(pdf), "a.jpg", pdf.Length)));
        Assert.Equal(ErrorCodes.PhotoFileRequired, await CodeOfAsync(() => Service().AddRfqPhotoAsync(_rfq.Id, Stream([]), "a.jpg", 0)));

        var small = new UploadSettings { RfqPhoto = new UploadLimit { MaxBytes = 10, MaxCount = 5 } };
        Assert.Equal(ErrorCodes.PhotoFileTooLarge, await CodeOfAsync(() => Service(small).AddRfqPhotoAsync(_rfq.Id, Stream(jpeg), "a.jpg", jpeg.Length)));

        // Looks like a JPEG at the start but is not an image.
        var fake = new byte[] { 0xFF, 0xD8, 0xFF, 0xE0, 1, 2, 3, 4, 5, 6, 7, 8, 9 };
        Assert.Equal(ErrorCodes.PhotoInvalidImage, await CodeOfAsync(() => Service().AddRfqPhotoAsync(_rfq.Id, Stream(fake), "a.jpg", fake.Length)));
        Assert.Empty(_storage.Files);
    }

    [Fact]
    public void ErrorCodes_HaveTranslationsInTheFrontend()
    {
        // Guard for the i18n parity: these exact keys are in useTranslation.js (checked by the frontend test too).
        Assert.Equal("photo.fileType", ErrorCodes.PhotoFileType);
        Assert.Equal("photo.fileTooLarge", ErrorCodes.PhotoFileTooLarge);
        Assert.Equal("photo.limit", ErrorCodes.PhotoLimit);
    }

    // ---------- metadata ----------

    [Fact]
    public async Task StoredPhoto_HasNoExifOrGps()
    {
        As(_buyerUser, _buyer);
        var original = JpegWithExif(orientation: 1);
        Assert.True(Contains(original, "GPSLatitude"));
        Assert.True(Contains(original, "Exif"));

        await Service().AddRfqPhotoAsync(_rfq.Id, Stream(original), "photo.jpg", original.Length);

        var stored = Assert.Single(_storage.Files).Value;
        Assert.False(Contains(stored, "GPSLatitude"));
        Assert.False(Contains(stored, "SecretCam"));
        Assert.False(Contains(stored, "Exif"));
        using var decoded = SKBitmap.Decode(stored);
        Assert.Equal((40, 20), (decoded.Width, decoded.Height));
    }

    [Fact]
    public async Task ExifOrientation_IsAppliedBeforeItIsStripped()
    {
        As(_buyerUser, _buyer);
        var rotated = JpegWithExif(orientation: 6); // stored sideways: must be turned upright
        await Service().AddRfqPhotoAsync(_rfq.Id, Stream(rotated), "photo.jpg", rotated.Length);

        using var decoded = SKBitmap.Decode(Assert.Single(_storage.Files).Value);
        Assert.Equal((20, 40), (decoded.Width, decoded.Height));
    }

    [Fact]
    public async Task LargeImages_AreShrunk()
    {
        As(_buyerUser, _buyer);
        var big = Image(SKEncodedImageFormat.Png, 3200, 1600);
        await Service().AddRfqPhotoAsync(_rfq.Id, Stream(big), "big.png", big.Length);
        using var decoded = SKBitmap.Decode(Assert.Single(_storage.Files).Value);
        Assert.Equal((1600, 800), (decoded.Width, decoded.Height));
    }

    private static bool Contains(byte[] data, string text) =>
        data.AsSpan().IndexOf(System.Text.Encoding.ASCII.GetBytes(text)) >= 0;

    // ---------- company logo / workshop / product images (public) ----------

    [Fact]
    public async Task CompanyPhotos_NewLogoReplacesTheOld_ListIsPublicAndHidesProductImages()
    {
        As(_supplierUser, _supplier);
        var first = await Service().AddMyCompanyPhotoAsync("Logo", Stream(Image(SKEncodedImageFormat.Png)), "logo.png", 100);
        var second = await Service().AddMyCompanyPhotoAsync("Logo", Stream(Image(SKEncodedImageFormat.Png)), "logo.png", 100);
        await Service().AddMyCompanyPhotoAsync("Workshop", Stream(Image(SKEncodedImageFormat.Jpeg)), "w.jpg", 100);
        var product = await Service().AddMyCompanyPhotoAsync("Product", Stream(Image(SKEncodedImageFormat.Jpeg)), "p.jpg", 100);

        _user.Id = null; // an anonymous visitor
        var list = await Service().ListCompanyPhotosAsync(_supplier.Id);
        Assert.Equal(["Logo", "Workshop"], list.Select(p => p.Kind));
        Assert.Equal(second.Id, list[0].Id);
        await Assert.ThrowsAsync<NotFoundException>(() => Service().GetCompanyPhotoAsync(first.Id));
        await using var file = (await Service().GetCompanyPhotoAsync(product.Id)).Content; // product images are public by id
        Assert.True(file.CanRead);
    }

    [Fact]
    public async Task CompanyPhotos_OnlyTheOwnerSupplierCanDelete_AndBuyersCannotUpload()
    {
        As(_supplierUser, _supplier);
        var photo = await Service().AddMyCompanyPhotoAsync("Workshop", Stream(Image(SKEncodedImageFormat.Jpeg)), "w.jpg", 100);

        As(_otherSupplierUser, _otherSupplier);
        await Assert.ThrowsAsync<NotFoundException>(() => Service().DeleteMyCompanyPhotoAsync(photo.Id));
        As(_buyerUser, _buyer);
        await Assert.ThrowsAsync<ForbiddenException>(() => Service().AddMyCompanyPhotoAsync("Logo", Stream(Image(SKEncodedImageFormat.Jpeg)), "l.jpg", 100));

        As(_supplierUser, _supplier);
        await Service().DeleteMyCompanyPhotoAsync(photo.Id);
        Assert.Empty(await Service().ListCompanyPhotosAsync(_supplier.Id));
    }

    [Fact]
    public async Task CompanyPhotos_WorkshopLimitComesFromConfiguration()
    {
        As(_supplierUser, _supplier);
        var settings = new UploadSettings { CompanyPhoto = new UploadLimit { MaxBytes = 5 * 1024 * 1024, MaxCount = 2 } };
        await Service(settings).AddMyCompanyPhotoAsync("Workshop", Stream(Image(SKEncodedImageFormat.Jpeg)), "w.jpg", 100);
        await Service(settings).AddMyCompanyPhotoAsync("Workshop", Stream(Image(SKEncodedImageFormat.Jpeg)), "w.jpg", 100);
        Assert.Equal(ErrorCodes.PhotoLimit, await CodeOfAsync(() =>
            Service(settings).AddMyCompanyPhotoAsync("Workshop", Stream(Image(SKEncodedImageFormat.Jpeg)), "w.jpg", 100)));
    }

    // ---------- product image list ----------

    private async Task<Guid> ProductPhotoAsync(Guid userId, Company company)
    {
        As(userId, company);
        return (await Service().AddMyCompanyPhotoAsync("Product", Stream(Image(SKEncodedImageFormat.Jpeg)), "p.jpg", 100)).Id;
    }

    private Task<string?> Normalize(string? json, Company company, int max = 5) =>
        ProductImageList.NormalizeAsync(_db, json, company.Id, max, CancellationToken.None);

    [Fact]
    public async Task ProductImages_EmptyIsFine_AndOwnPhotosAreAccepted()
    {
        Assert.Null(await Normalize(null, _supplier));
        Assert.Null(await Normalize("", _supplier));
        Assert.Null(await Normalize("[]", _supplier));

        var id = await ProductPhotoAsync(_supplierUser, _supplier);
        var path = $"/api/v1/company-photos/{id}";
        Assert.Equal($"[\"{path}\"]", await Normalize($"[\"{path}\"]", _supplier));
    }

    [Fact]
    public async Task ProductImages_RefuseOtherPeoplesPhotos_OutsideUrls_AndTooMany()
    {
        var mine = await ProductPhotoAsync(_supplierUser, _supplier);
        var theirs = await ProductPhotoAsync(_otherSupplierUser, _otherSupplier);

        Assert.Equal(ErrorCodes.PhotoProductImagesInvalid, CodeOf(await Record.ExceptionAsync(() => Normalize($"[\"/api/v1/company-photos/{theirs}\"]", _supplier))));
        Assert.Equal(ErrorCodes.PhotoProductImagesInvalid, CodeOf(await Record.ExceptionAsync(() => Normalize("[\"https://evil.example/x.png\"]", _supplier))));
        Assert.Equal(ErrorCodes.PhotoProductImagesInvalid, CodeOf(await Record.ExceptionAsync(() => Normalize("not json", _supplier))));
        Assert.Equal(ErrorCodes.PhotoProductImagesInvalid, CodeOf(await Record.ExceptionAsync(() => Normalize($"[\"/api/v1/company-photos/{mine}\"]", _supplier, max: 0))));
    }

    // ---------- helpers ----------

    private sealed class MemoryStorage : IFileStorageService
    {
        public Dictionary<string, byte[]> Files { get; } = [];

        public async Task<string> StoreAsync(Guid companyId, string documentType, string extension, Stream content, CancellationToken cancellationToken = default)
        {
            using var copy = new MemoryStream();
            await content.CopyToAsync(copy, cancellationToken);
            var key = $"{companyId}/{documentType}/{Guid.NewGuid()}{extension}";
            Files[key] = copy.ToArray();
            return key;
        }

        public Task<bool> ExistsAsync(string storageKey, CancellationToken cancellationToken = default) => Task.FromResult(Files.ContainsKey(storageKey));

        public Task<Stream> RetrieveAsync(string storageKey, CancellationToken cancellationToken = default) =>
            Files.TryGetValue(storageKey, out var bytes) ? Task.FromResult<Stream>(new MemoryStream(bytes)) : throw new FileNotFoundException();

        public Task DeleteAsync(string storageKey, CancellationToken cancellationToken = default)
        {
            Files.Remove(storageKey);
            return Task.CompletedTask;
        }
    }
}
