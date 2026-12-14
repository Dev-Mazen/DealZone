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
/// Item 14 + P2 A-11: two verification levels. Level 1 = documents (commercial register + tax card; both optional,
/// but they are the basis). With one or none, the supplier is verified by a field visit.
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

    private FieldVerificationService Visits() => new(Db, User, _storage, Clock, TestServiceKit.NoOp<INotificationService>(), new UploadValidator(Options.Create(new UploadSettings())), NullLogger<FieldVerificationService>.Instance);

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
        Assert.Null(company.IssuesInvoices); // derived at read time, the visit no longer overwrites the company row
        var derived = (await SupplierInvoicesResolver.ResolveAsync(Db, [company], default))[company.Id];
        Assert.Equal((false, InvoicesSource.FieldVisit), derived); // "no" is a valid answer and is shown on the profile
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

        // A buyer company can be field-visited by the admin too (same checklist).
        AsAdmin();
        await Visits().RecordCheckAsync(Buyer.Id, new RecordFieldVisitCheckRequest("YearsActive", true, "3"));
        Assert.Single(Db.SupplierFieldVisitChecks.Where(c => c.Visit.CompanyId == Buyer.Id));
    }

    private void AddDoc(VerificationDocumentType type, Guid? companyId = null)
    {
        var key = $"k-{type}-{Guid.NewGuid():N}";
        Db.VerificationDocuments.Add(new VerificationDocument
        {
            Id = Guid.NewGuid(), CompanyId = companyId ?? Supplier.Id, DocumentType = type,
            FileName = $"{type}.pdf", StorageKey = key, ContentType = "application/pdf", FileSizeBytes = 10,
        });
        _storage.Keys.Add(key);
    }

    private void SetSupplier(CompanyVerificationStatus status, VerificationLevel level = VerificationLevel.None)
    {
        var c = Db.Companies.Single(x => x.Id == Supplier.Id);
        c.VerificationStatus = status;
        c.VerificationLevel = level;
        Db.SaveChanges();
        Db.ChangeTracker.Clear();
    }

    private AdminService Admin() => new(Db, User, _storage, TestServiceKit.NoOp<IEmailService>(), TestServiceKit.NoOp<INotificationService>(),
        Clock, NullLogger<AdminService>.Instance);

    private VerificationService Verification() => new(Db, User, _storage, TestServiceKit.NoOp<INotificationService>(), Clock,
        new UploadValidator(Options.Create(new UploadSettings())), NullLogger<VerificationService>.Instance);

    // P2 A-11 — both documents uploaded: normal documents review, result level 1.
    [Fact]
    public async Task BothDocuments_SubmitFollowsDocumentsRoute_AndApprovalGivesLevel1()
    {
        AddDoc(VerificationDocumentType.CommercialRegister);
        AddDoc(VerificationDocumentType.TaxCard);
        Db.SaveChanges();
        ActAsSupplier();
        await Verification().SubmitForReviewAsync();
        Assert.Equal("Documents", (await Verification().GetVerificationStatusAsync()).VerificationRoute);

        AsAdmin();
        var queued = (await Admin().GetPendingCompaniesAsync()).Single(c => c.CompanyId == Supplier.Id);
        Assert.Equal("Documents", queued.VerificationRoute);
        await Admin().ApproveCompanyAsync(Supplier.Id);

        Db.ChangeTracker.Clear();
        var company = Db.Companies.Single(c => c.Id == Supplier.Id);
        Assert.Equal(CompanyVerificationStatus.Approved, company.VerificationStatus);
        Assert.Equal(VerificationLevel.Documents, company.VerificationLevel);
        Assert.Equal(VerificationLevel.Documents, Db.VerificationDecisions.Single(d => d.CompanyId == Supplier.Id).Level);
    }

    // P2 A-11 — only one document: submission is accepted, the request is a field-visit candidate,
    // and approval on documents is refused (the field visit approves it).
    [Theory]
    [InlineData(VerificationDocumentType.TaxCard, "CommercialRegister")]
    [InlineData(VerificationDocumentType.CommercialRegister, "TaxCard")]
    public async Task OneDocument_SubmitIsAccepted_AsFieldVisitCandidate_AndDocumentsApprovalIsRefused(VerificationDocumentType uploaded, string missing)
    {
        AddDoc(uploaded);
        Db.SaveChanges();
        ActAsSupplier();
        await Verification().SubmitForReviewAsync();

        var status = await Verification().GetVerificationStatusAsync();
        Assert.Equal("UnderReview", status.CompanyVerificationStatus);
        Assert.Equal("FieldVisit", status.VerificationRoute);
        Assert.Equal([missing], status.MissingBaseDocuments!);

        AsAdmin();
        Assert.Equal("FieldVisit", (await Admin().GetPendingCompaniesAsync()).Single(c => c.CompanyId == Supplier.Id).VerificationRoute);
        var ex = await Assert.ThrowsAsync<ConflictException>(() => Admin().ApproveCompanyAsync(Supplier.Id));
        Assert.Equal(ErrorCodes.VerificationFieldVisitRequired, ex.GetCode());
        Db.ChangeTracker.Clear();
        Assert.Equal(CompanyVerificationStatus.UnderReview, Db.Companies.Single(c => c.Id == Supplier.Id).VerificationStatus);
    }

    // P2 A-11 — no documents: submission is accepted (no "required" error) and goes to the field-visit queue.
    [Fact]
    public async Task NoDocuments_SubmitIsAccepted_AsFieldVisitCandidate_ThenFieldVisitGivesLevel2()
    {
        ActAsSupplier();
        await Verification().SubmitForReviewAsync();
        var status = await Verification().GetVerificationStatusAsync();
        Assert.Equal("FieldVisit", status.VerificationRoute);
        Assert.Equal(["CommercialRegister", "TaxCard"], status.MissingBaseDocuments!);

        AsAdmin();
        var detail = await Admin().GetCompanyVerificationAsync(Supplier.Id);
        Assert.Equal("FieldVisit", detail.VerificationRoute);

        await RecordAllSixAsync();
        await Visits().CompleteAsync(Supplier.Id);
        Db.ChangeTracker.Clear();
        Assert.Equal(VerificationLevel.FieldVerified, Db.Companies.Single(c => c.Id == Supplier.Id).VerificationLevel);
    }

    // P2 A-11 — the missing document can be uploaded at any time (under review, or after a field-visit approval),
    // but an uploaded one is never replaced while under review.
    [Fact]
    public async Task MissingBaseDocument_CanBeAddedUnderReview_ButNotReplaced()
    {
        AddDoc(VerificationDocumentType.TaxCard);
        Db.SaveChanges();
        SetSupplier(CompanyVerificationStatus.UnderReview);
        ActAsSupplier();

        await Verification().UploadDocumentAsync((int)VerificationDocumentType.CommercialRegister, new MemoryStream(Pdf), "cr.pdf", "application/pdf", Pdf.Length);
        Assert.Equal("Documents", (await Verification().GetVerificationStatusAsync()).VerificationRoute);

        await Assert.ThrowsAsync<ConflictException>(() =>
            Verification().UploadDocumentAsync((int)VerificationDocumentType.TaxCard, new MemoryStream(Pdf), "tax2.pdf", "application/pdf", Pdf.Length));
        await Assert.ThrowsAsync<ConflictException>(() =>
            Verification().UploadDocumentAsync((int)VerificationDocumentType.QualityCertificate, new MemoryStream(Pdf), "q.pdf", "application/pdf", Pdf.Length));
    }

    [Fact]
    public async Task FieldVerifiedSupplier_CanStillUploadTheMissingDocument_WithoutChangingItsLevel()
    {
        SetSupplier(CompanyVerificationStatus.Approved, VerificationLevel.FieldVerified);
        ActAsSupplier();
        await Verification().UploadDocumentAsync((int)VerificationDocumentType.TaxCard, new MemoryStream(Pdf), "tax.pdf", "application/pdf", Pdf.Length);

        Db.ChangeTracker.Clear();
        var c = Db.Companies.Single(x => x.Id == Supplier.Id);
        Assert.Equal(CompanyVerificationStatus.Approved, c.VerificationStatus);
        Assert.Equal(VerificationLevel.FieldVerified, c.VerificationLevel);
    }

    // P2 A-11 — suppliers already verified before the rule change keep their status and level.
    [Fact]
    public async Task AlreadyVerifiedSupplier_WithOnlyTheTaxCard_KeepsStatusAndLevel()
    {
        AddDoc(VerificationDocumentType.TaxCard);
        Db.SaveChanges();
        SetSupplier(CompanyVerificationStatus.Approved, VerificationLevel.Documents);

        ActAsSupplier();
        var status = await Verification().GetVerificationStatusAsync();
        Assert.Equal("Approved", status.CompanyVerificationStatus);
        Assert.Equal("Documents", status.VerificationLevel);
        // Not a field-verified supplier: its approved file set is locked as before.
        await Assert.ThrowsAsync<ConflictException>(() =>
            Verification().UploadDocumentAsync((int)VerificationDocumentType.CommercialRegister, new MemoryStream(Pdf), "cr.pdf", "application/pdf", Pdf.Length));

        AsAdmin();
        Assert.DoesNotContain(await Admin().GetPendingCompaniesAsync(), c => c.CompanyId == Supplier.Id);
        Db.ChangeTracker.Clear();
        var c = Db.Companies.Single(x => x.Id == Supplier.Id);
        Assert.Equal(CompanyVerificationStatus.Approved, c.VerificationStatus);
        Assert.Equal(VerificationLevel.Documents, c.VerificationLevel);
    }

    // Buyers follow the same route as suppliers: no document is mandatory to submit.
    [Fact]
    public async Task Buyer_WithNoDocuments_CanSubmit_ForAFieldVisit()
    {
        Db.Companies.Single(c => c.Id == Buyer.Id).VerificationStatus = CompanyVerificationStatus.Pending;
        Db.CompanyContactDetails.Add(new CompanyContactDetails
        {
            CompanyId = Buyer.Id, CorporateEmail = "b@test.local", CorporatePhone = "+201000000001", AddressLine1 = "Nasr City",
        });
        Db.SaveChanges();
        ActAsBuyer();
        await Verification().SubmitForReviewAsync();
        Db.ChangeTracker.Clear();
        Assert.Equal(CompanyVerificationStatus.UnderReview, Db.Companies.Single(c => c.Id == Buyer.Id).VerificationStatus);
    }

    // ── Chosen verification methods: documents, field visit, or both (independent statuses) ──

    [Fact]
    public async Task Method_DocumentsOnly_ApprovalOfDocumentsApprovesTheCompany()
    {
        AddDoc(VerificationDocumentType.CommercialRegister);
        AddDoc(VerificationDocumentType.TaxCard);
        Db.SaveChanges();
        ActAsSupplier();
        await Verification().SubmitForReviewAsync(new("Documents"));
        AsAdmin();
        await Admin().ApproveCompanyAsync(Supplier.Id);
        Db.ChangeTracker.Clear();
        var c = Db.Companies.Single(x => x.Id == Supplier.Id);
        Assert.Equal(VerificationMethod.Documents, c.VerificationMethod);
        Assert.Equal(CompanyVerificationStatus.Approved, c.DocumentsVerificationStatus);
        Assert.Equal(CompanyVerificationStatus.Pending, c.FieldVisitVerificationStatus);
        Assert.Equal(CompanyVerificationStatus.Approved, c.VerificationStatus);
        Assert.Equal(VerificationLevel.Documents, c.VerificationLevel);
    }

    [Fact]
    public async Task Method_FieldVisitOnly_NeedsNoDocuments_AndDocumentsApprovalIsRefused()
    {
        ActAsSupplier();
        await Verification().SubmitForReviewAsync(new("FieldVisit"));
        AsAdmin();
        await Assert.ThrowsAsync<ConflictException>(() => Admin().ApproveCompanyAsync(Supplier.Id));
        await RecordAllSixAsync();
        await Visits().CompleteAsync(Supplier.Id);
        Db.ChangeTracker.Clear();
        var c = Db.Companies.Single(x => x.Id == Supplier.Id);
        Assert.Equal(CompanyVerificationStatus.Approved, c.FieldVisitVerificationStatus);
        Assert.Equal(CompanyVerificationStatus.Pending, c.DocumentsVerificationStatus);
        Assert.Equal(CompanyVerificationStatus.Approved, c.VerificationStatus);
        Assert.Equal(VerificationLevel.FieldVerified, c.VerificationLevel);
    }

    [Fact]
    public async Task Method_Both_StatusesAreIndependent_AndOverallNeedsBoth()
    {
        AddDoc(VerificationDocumentType.CommercialRegister);
        AddDoc(VerificationDocumentType.TaxCard);
        Db.SaveChanges();
        ActAsSupplier();
        await Verification().SubmitForReviewAsync(new("Both"));
        AsAdmin();

        await Admin().ApproveCompanyAsync(Supplier.Id);
        Db.ChangeTracker.Clear();
        var c = Db.Companies.Single(x => x.Id == Supplier.Id);
        Assert.Equal(CompanyVerificationStatus.Approved, c.DocumentsVerificationStatus);
        Assert.Equal(CompanyVerificationStatus.UnderReview, c.FieldVisitVerificationStatus);
        Assert.Equal(CompanyVerificationStatus.UnderReview, c.VerificationStatus);

        await Admin().RequestChangesAsync(Supplier.Id, "Need a clearer shop address", "FieldVisit");
        Db.ChangeTracker.Clear();
        c = Db.Companies.Single(x => x.Id == Supplier.Id);
        Assert.Equal(CompanyVerificationStatus.Approved, c.DocumentsVerificationStatus);
        Assert.Equal(CompanyVerificationStatus.ChangesRequired, c.FieldVisitVerificationStatus);

        await RecordAllSixAsync();
        await Visits().CompleteAsync(Supplier.Id);
        Db.ChangeTracker.Clear();
        c = Db.Companies.Single(x => x.Id == Supplier.Id);
        Assert.Equal(CompanyVerificationStatus.Approved, c.VerificationStatus);
        Assert.Equal(VerificationLevel.FieldVerified, c.VerificationLevel);
    }

    [Fact]
    public async Task Method_Documents_RequiresBothBaseDocuments_AndAnInvalidMethodIsRefused()
    {
        AddDoc(VerificationDocumentType.TaxCard);
        Db.SaveChanges();
        ActAsSupplier();
        await Assert.ThrowsAsync<ValidationException>(() => Verification().SubmitForReviewAsync(new("Documents")));
        await Assert.ThrowsAsync<ValidationException>(() => Verification().SubmitForReviewAsync(new("Both")));
        await Assert.ThrowsAsync<ValidationException>(() => Verification().SubmitForReviewAsync(new("Nonsense")));
    }

    [Fact]
    public async Task Verification_BeforeCompanyInfoIsComplete_ReturnsProfileRequired()
    {
        var c = Db.Companies.Single(x => x.Id == Supplier.Id);
        c.City = "";
        Db.SaveChanges();
        Db.ChangeTracker.Clear();
        ActAsSupplier();
        var ex = await Assert.ThrowsAsync<ConflictException>(() => Verification().GetVerificationStatusAsync());
        Assert.Equal(ErrorCodes.CompanyProfileRequired, ex.Data[ErrorCodes.DataKey]);
        await Assert.ThrowsAsync<ConflictException>(() => Verification().SubmitForReviewAsync(new("FieldVisit")));
    }

    [Fact]
    public async Task IssuesInvoices_IsTrueFromAnApprovedTaxCard_AndFromTheFieldVisitOtherwise()
    {
        var company = Db.Companies.Single(c => c.Id == Supplier.Id);
        company.IssuesInvoices = null;
        AddDoc(VerificationDocumentType.TaxCard);
        Db.SaveChanges();

        // A tax card that is not approved yet decides nothing.
        var none = await SupplierInvoicesResolver.ResolveAsync(Db, [company], default);
        Assert.Equal(((bool?)null, (string?)null), none[company.Id]);

        // Field-visit answer decides when there is no approved tax card.
        AsAdmin();
        await Visits().RecordCheckAsync(company.Id, new RecordFieldVisitCheckRequest("Invoices", true, IssuesInvoices: false));
        var visit = await SupplierInvoicesResolver.ResolveAsync(Db, [company], default);
        Assert.Equal((false, InvoicesSource.FieldVisit), visit[company.Id]);

        // An approved tax card wins and the source says so.
        Db.VerificationDocuments.Single(d => d.CompanyId == company.Id && d.DocumentType == VerificationDocumentType.TaxCard).Status = VerificationDocumentStatus.Approved;
        Db.SaveChanges();
        var tax = await SupplierInvoicesResolver.ResolveAsync(Db, [company], default);
        Assert.Equal((true, InvoicesSource.TaxCard), tax[company.Id]);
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

        var invoices = (await SupplierInvoicesResolver.ResolveAsync(Db, [company], default))[company.Id];
        var profile = CompanyService.ProfileOf(company, Clock.UtcNow, invoices);

        Assert.Equal("FieldVerified", profile.VerificationLevel);
        Assert.Equal("500 m", profile.MinimumOrder);
        Assert.False(profile.IssuesInvoices);
        Assert.Equal(InvoicesSource.FieldVisit, profile.IssuesInvoicesSource);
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
