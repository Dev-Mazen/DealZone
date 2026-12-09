using DealZone.Application.Common.Exceptions;
using DealZone.Application.Common.Interfaces;
using DealZone.Application.Companies.DTOs;
using DealZone.Domain.Catalog;
using DealZone.Domain.Companies;
using DealZone.Domain.Exceptions;
using DealZone.Domain.Identity;
using DealZone.Domain.Rfqs;
using DealZone.Infrastructure.Options;
using DealZone.Infrastructure.Services;
using DealZone.IntegrationTests.Privacy;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging.Abstractions;
using Microsoft.Extensions.Options;

namespace DealZone.IntegrationTests.Orders;

/// <summary>
/// Item 14: two verification levels. Level 1 = documents (tax card; the commercial register is optional).
/// Level 2 = admin field visit with the 6-point checklist. The owner's ID number / image is never stored.
/// Both levels receive RFQs.
/// </summary>
public class SupplierVerificationLevelTests : OrderFlowTestBase
{
    private static readonly byte[] Png = [0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A, 0, 0, 0, 0];
    private static readonly byte[] Pdf = "%PDF-1.4\n"u8.ToArray();
    private readonly Guid _adminId = Guid.NewGuid();
    private readonly MemoryStorage _storage = new();

    public SupplierVerificationLevelTests()
    {
        // A small workshop: no commercial register, not verified yet.
        Db.Users.Add(new User { Id = _adminId, Email = "admin@test.local", FullName = "Admin Mona" });
        var supplier = Db.Companies.Single(c => c.Id == Supplier.Id);
        supplier.VerificationStatus = CompanyVerificationStatus.Pending;
        Db.CompanyContactDetails.Add(new CompanyContactDetails
        {
            CompanyId = Supplier.Id, TaxIdNumber = "123456789", CommercialRegistrationNumber = null,
            CorporateEmail = "w@test.local", CorporatePhone = "+201000000000", AddressLine1 = "Shubra",
        });
        Db.SaveChanges();
        Db.ChangeTracker.Clear();
    }

    private void AsAdmin() { User.Id = _adminId; User.CompanyId = null; User.IsSystemAdmin = true; }

    private FieldVerificationService Visits() => new(Db, User, _storage, Clock, TestServiceKit.NoOp<INotificationService>(), NullLogger<FieldVerificationService>.Instance);

    private Task<FieldVisitDto> Check(string point, bool passed = true, string? value = null, bool? invoices = null, decimal? lat = null, decimal? lng = null) =>
        Visits().RecordCheckAsync(Supplier.Id, new RecordFieldVisitCheckRequest(point, passed, value, invoices, lat, lng));

    private async Task RecordAllSixAsync()
    {
        AsAdmin();
        await Visits().UploadPhotoAsync(Supplier.Id, new MemoryStream(Png), "shop.png", Png.Length);
        await Check("ShopPhotoGps", lat: 30.0444m, lng: 31.2357m);
        await Check("OwnerIdentity");
        await Check("YearsActive", value: "12");
        await Check("CustomerReferences", value: "El Nour Garments\nDelta Fashion\nCairo Kids Wear");
        await Check("Sample", value: "Cotton jersey 180 GSM");
        await Check("Invoices", invoices: false);
    }

    [Fact]
    public async Task SupplierWithoutCommercialRegister_IsFieldVerified_WithLevelLogAndAdminNameOnEachPoint()
    {
        await RecordAllSixAsync();
        var done = await Visits().CompleteAsync(Supplier.Id);

        Assert.Equal("Completed", done.Status);
        Assert.Equal("FieldVerified", done.VerificationLevel);
        Db.ChangeTracker.Clear();
        var company = Db.Companies.Single(c => c.Id == Supplier.Id);
        Assert.Equal(CompanyVerificationStatus.Approved, company.VerificationStatus);
        Assert.Equal(VerificationLevel.FieldVerified, company.VerificationLevel);
        Assert.False(company.IssuesInvoices); // "no" is a valid answer and is shown on the profile
        Assert.Null(Db.CompanyContactDetails.Single(c => c.CompanyId == Supplier.Id).CommercialRegistrationNumber);

        var decision = Db.VerificationDecisions.Single(d => d.CompanyId == Supplier.Id);
        Assert.Equal(VerificationLevel.FieldVerified, decision.Level);
        Assert.Equal(_adminId, decision.ReviewedByUserId);

        var checks = Db.SupplierFieldVisitChecks.ToList();
        Assert.Equal(6, checks.Count);
        Assert.All(checks, c => Assert.Equal("Admin Mona", c.CheckedByName));
        Assert.All(checks, c => Assert.Equal(Clock.UtcNow, c.CheckedAtUtc));
        Assert.Equal("El Nour Garments | Delta Fashion | Cairo Kids Wear", checks.Single(c => c.Point == FieldVisitPoint.CustomerReferences).Value);
    }

    [Fact]
    public async Task OwnerIdentity_NeverStoresTheIdNumberOrImage()
    {
        AsAdmin();
        var ex = await Assert.ThrowsAsync<ValidationException>(() => Check("OwnerIdentity", value: "29801011234567"));
        Assert.Contains(ErrorCodes.FieldVisitOwnerIdNoData, ex.ErrorCodes.SelectMany(e => e.Value));
        Db.ChangeTracker.Clear();
        Assert.DoesNotContain(Db.SupplierFieldVisitChecks, c => c.Value != null && c.Value.Contains("29801011234567"));

        await Check("OwnerIdentity");
        Db.ChangeTracker.Clear();
        Assert.Null(Db.SupplierFieldVisitChecks.Single(c => c.Point == FieldVisitPoint.OwnerIdentity).Value);

        // The model has nowhere to keep an ID number or an ID image.
        var props = typeof(SupplierFieldVisit).GetProperties().Concat(typeof(SupplierFieldVisitCheck).GetProperties()).Select(p => p.Name.ToLowerInvariant());
        Assert.DoesNotContain(props, n => n.Contains("national") || n.Contains("idnumber") || n.Contains("idimage") || n.Contains("idphoto"));
    }

    [Fact]
    public async Task Complete_WithMissingPoints_IsRejected_AndSupplierStaysUnverified()
    {
        AsAdmin();
        await Check("YearsActive", value: "3");
        var ex = await Assert.ThrowsAsync<ConflictException>(() => Visits().CompleteAsync(Supplier.Id));
        Assert.Equal(ErrorCodes.FieldVisitIncomplete, ex.Data[ErrorCodes.DataKey]);
        Db.ChangeTracker.Clear();
        Assert.Equal(VerificationLevel.None, Db.Companies.Single(c => c.Id == Supplier.Id).VerificationLevel);
        Assert.Equal(CompanyVerificationStatus.Pending, Db.Companies.Single(c => c.Id == Supplier.Id).VerificationStatus);
    }

    [Fact]
    public async Task PointRules_GpsReferencesInvoicesAndPhoto_AreValidated()
    {
        AsAdmin();
        var noPhoto = await Assert.ThrowsAsync<ValidationException>(() => Check("ShopPhotoGps", lat: 30m, lng: 31m));
        Assert.Contains(ErrorCodes.FieldVisitPhotoRequired, noPhoto.ErrorCodes.SelectMany(e => e.Value));
        var badGps = await Assert.ThrowsAsync<ValidationException>(() => Check("ShopPhotoGps", lat: 120m, lng: 31m));
        Assert.Contains(ErrorCodes.FieldVisitGpsInvalid, badGps.ErrorCodes.SelectMany(e => e.Value));
        var twoRefs = await Assert.ThrowsAsync<ValidationException>(() => Check("CustomerReferences", value: "A\nB"));
        Assert.Contains(ErrorCodes.FieldVisitReferencesRequired, twoRefs.ErrorCodes.SelectMany(e => e.Value));
        var phoneRef = await Assert.ThrowsAsync<ValidationException>(() => Check("CustomerReferences", value: "A\nB\nCall 01012345678"));
        Assert.Contains(ErrorCodes.NegotiationNoteContact, phoneRef.ErrorCodes.SelectMany(e => e.Value));
        var noAnswer = await Assert.ThrowsAsync<ValidationException>(() => Check("Invoices"));
        Assert.Contains(ErrorCodes.FieldVisitInvoicesAnswer, noAnswer.ErrorCodes.SelectMany(e => e.Value));
        var pdf = await Assert.ThrowsAsync<ValidationException>(() => Visits().UploadPhotoAsync(Supplier.Id, new MemoryStream(Pdf), "shop.pdf", Pdf.Length));
        Assert.Contains(ErrorCodes.FieldVisitPhotoType, pdf.ErrorCodes.SelectMany(e => e.Value));
        await Assert.ThrowsAsync<ValidationException>(() => Check("Nonsense"));
    }

    [Fact]
    public async Task FieldVisit_IsAdminOnly_AndSuppliersOnly()
    {
        ActAsSupplier();
        await Assert.ThrowsAnyAsync<Exception>(() => Check("YearsActive", value: "3"));
        Assert.Empty(Db.SupplierFieldVisitChecks);

        AsAdmin();
        var ex = await Assert.ThrowsAsync<ConflictException>(() =>
            Visits().RecordCheckAsync(Buyer.Id, new RecordFieldVisitCheckRequest("YearsActive", true, "3")));
        Assert.Equal(ErrorCodes.FieldVisitSupplierOnly, ex.Data[ErrorCodes.DataKey]);
    }

    [Fact]
    public async Task DocumentsApproval_NeedsOnlyTheTaxCard_AndGivesLevel1()
    {
        var doc = new VerificationDocument
        {
            Id = Guid.NewGuid(), CompanyId = Supplier.Id, DocumentType = VerificationDocumentType.TaxCard,
            FileName = "tax.pdf", StorageKey = "k-tax", ContentType = "application/pdf", FileSizeBytes = 10,
        };
        Db.VerificationDocuments.Add(doc);
        Db.Companies.Single(c => c.Id == Supplier.Id).VerificationStatus = CompanyVerificationStatus.UnderReview;
        Db.SaveChanges();
        _storage.Keys.Add("k-tax");
        AsAdmin();

        await new AdminService(Db, User, _storage, TestServiceKit.NoOp<IEmailService>(), TestServiceKit.NoOp<INotificationService>(),
            Clock, NullLogger<AdminService>.Instance).ApproveCompanyAsync(Supplier.Id);

        Db.ChangeTracker.Clear();
        var company = Db.Companies.Single(c => c.Id == Supplier.Id);
        Assert.Equal(CompanyVerificationStatus.Approved, company.VerificationStatus);
        Assert.Equal(VerificationLevel.Documents, company.VerificationLevel);
        Assert.Equal(VerificationLevel.Documents, Db.VerificationDecisions.Single(d => d.CompanyId == Supplier.Id).Level);
    }

    [Fact]
    public async Task FieldVerifiedSupplier_ReceivesMatchingRfqs()
    {
        var textiles = new MaterialCategory { Id = Guid.NewGuid(), Code = "TEXTILES", NameAr = "منسوجات", NameEn = "Textiles" };
        var unit = new UnitOfMeasure { Id = Guid.NewGuid(), Code = "m", NameAr = "متر", NameEn = "Metre" };
        Db.AddRange(textiles, unit);
        Db.CatalogProducts.Add(new CatalogProduct { Id = Guid.NewGuid(), CategoryId = textiles.Id, UnitId = unit.Id, SupplierCompanyId = Supplier.Id, NameAr = "قطن", NameEn = "Cotton", UnitPrice = 10 });
        var rfq = new Rfq
        {
            Id = Guid.NewGuid(), RfqNumber = "RFQ-L2", BuyerCompanyId = Buyer.Id, Title = "Cotton", Status = RfqStatus.Published,
            ClosingDateUtc = Clock.UtcNow.AddDays(3), DeliveryGovernorate = "Giza", DeliveryCity = "Giza", DeliveryAddress = "x",
        };
        Db.Rfqs.Add(rfq);
        Db.RfqItems.Add(new RfqItem { Id = Guid.NewGuid(), RfqId = rfq.Id, CategoryId = textiles.Id, MaterialName = "Cotton", Quantity = 1, LineNumber = 1 });
        Db.SaveChanges();
        var router = new RfqSupplierRouter(Db, Options.Create(new RoutingSettings()), NullLogger<RfqSupplierRouter>.Instance);

        Assert.DoesNotContain(Supplier.Id, await router.SelectSuppliersAsync(rfq.Id)); // not verified yet

        await RecordAllSixAsync();
        await Visits().CompleteAsync(Supplier.Id);
        Db.ChangeTracker.Clear();

        Assert.Contains(Supplier.Id, await router.SelectSuppliersAsync(rfq.Id));
    }

    [Fact]
    public async Task Profile_ShowsLevelMoqInvoicesAndYearsActive()
    {
        await RecordAllSixAsync();
        await Visits().CompleteAsync(Supplier.Id);
        Db.ChangeTracker.Clear();
        var company = Db.Companies.Single(c => c.Id == Supplier.Id);
        company.MinimumOrder = "500 m";
        company.EstablishedYear = 2010;

        var profile = CompanyService.ProfileOf(company, Clock.UtcNow);

        Assert.Equal("FieldVerified", profile.VerificationLevel);
        Assert.Equal("500 m", profile.MinimumOrder);
        Assert.False(profile.IssuesInvoices);
        Assert.Equal(Clock.UtcNow.Year - 2010, profile.YearsActive);

        company.VerificationStatus = CompanyVerificationStatus.Rejected;
        Assert.Null(CompanyService.ProfileOf(company, Clock.UtcNow).VerificationLevel); // no badge unless approved
    }

    private sealed class MemoryStorage : IFileStorageService
    {
        public HashSet<string> Keys { get; } = [];

        public Task<string> StoreAsync(Guid companyId, string documentType, string extension, Stream content, CancellationToken cancellationToken = default)
        {
            var key = $"{companyId:N}/{documentType}/{Guid.NewGuid():N}{extension}";
            Keys.Add(key);
            return Task.FromResult(key);
        }

        public Task<bool> ExistsAsync(string storageKey, CancellationToken cancellationToken = default) => Task.FromResult(Keys.Contains(storageKey));
        public Task<Stream> RetrieveAsync(string storageKey, CancellationToken cancellationToken = default) => Task.FromResult<Stream>(new MemoryStream(Png));
        public Task DeleteAsync(string storageKey, CancellationToken cancellationToken = default) { Keys.Remove(storageKey); return Task.CompletedTask; }
    }
}
