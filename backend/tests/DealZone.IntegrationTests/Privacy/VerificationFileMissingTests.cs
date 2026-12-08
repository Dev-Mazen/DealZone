using DealZone.Domain.Exceptions;
using DealZone.Application.Common.Interfaces;
using DealZone.Domain.Companies;
using DealZone.Domain.Identity;
using DealZone.Infrastructure.Options;
using DealZone.Infrastructure.Persistence;
using DealZone.Infrastructure.Services;
using Microsoft.Extensions.Logging.Abstractions;
using Microsoft.Extensions.Options;

namespace DealZone.IntegrationTests.Privacy;

/// <summary>
/// P0-4: a verification document whose file is missing must never be replaced by a generated PDF,
/// and the admin must not be able to approve the company while any file is missing.
/// </summary>
public sealed class VerificationFileMissingTests : IDisposable
{
    private readonly string _root = Path.Combine(Path.GetTempPath(), "dz-files-" + Guid.NewGuid().ToString("N"));
    private readonly DealZoneDbContext _db = TestServiceKit.NewContext();
    private readonly FakeCurrentUser _admin = new() { Id = Guid.NewGuid(), IsSystemAdmin = true };
    private readonly LocalFileStorageService _storage;
    private readonly Company _company;

    public VerificationFileMissingTests()
    {
        Directory.CreateDirectory(_root);
        _storage = new LocalFileStorageService(Options.Create(new FileStorageSettings { RootPath = _root }), NullLogger<LocalFileStorageService>.Instance);

        var ownerId = Guid.NewGuid();
        _db.Users.Add(new User { Id = ownerId, Email = "owner@test.local", FullName = "Owner" });
        _db.Users.Add(new User { Id = _admin.Id!.Value, Email = "admin@test.local", FullName = "Admin", IsSystemAdmin = true });
        _company = new Company
        {
            Id = Guid.NewGuid(), LegalName = "Weaver Co", TradeName = "Weaver", CompanyType = CompanyType.Supplier,
            Governorate = "Cairo", City = "Shubra", PrimaryContactUserId = ownerId,
            VerificationStatus = CompanyVerificationStatus.UnderReview,
        };
        _db.Companies.Add(_company);
        _db.SaveChanges();
    }

    public void Dispose()
    {
        try { Directory.Delete(_root, recursive: true); } catch (IOException) { }
    }

    private async Task<VerificationDocument> AddDocument(VerificationDocumentType type, bool storeFile)
    {
        var key = storeFile
            ? await _storage.StoreAsync(_company.Id, type.ToString(), ".pdf", new MemoryStream("%PDF-1.4 real"u8.ToArray()))
            : $"{_company.Id}/{type}/{Guid.NewGuid()}.pdf";
        var doc = new VerificationDocument
        {
            Id = Guid.NewGuid(), CompanyId = _company.Id, DocumentType = type, FileName = $"{type}.pdf",
            StorageKey = key, ContentType = "application/pdf", FileSizeBytes = 10,
        };
        _db.VerificationDocuments.Add(doc);
        await _db.SaveChangesAsync();
        return doc;
    }

    private AdminService Admin() => new(_db, _admin, _storage, TestServiceKit.NoOp<IEmailService>(),
        TestServiceKit.NoOp<INotificationService>(), new FixedClock(), NullLogger<AdminService>.Instance);

    // ---------- storage ----------

    [Fact]
    public async Task Retrieve_MissingFile_Throws_AndCreatesNothing()
    {
        var key = $"{_company.Id}/TaxCard/{Guid.NewGuid()}.pdf";

        await Assert.ThrowsAsync<FileNotFoundException>(() => _storage.RetrieveAsync(key));

        Assert.False(await _storage.ExistsAsync(key));
        Assert.Empty(Directory.EnumerateFiles(_root, "*", SearchOption.AllDirectories));
    }

    [Fact]
    public async Task Retrieve_ExistingFile_ReturnsRealBytes()
    {
        var key = await _storage.StoreAsync(_company.Id, "TaxCard", ".pdf", new MemoryStream("%PDF-1.4 real"u8.ToArray()));

        await using var stream = await _storage.RetrieveAsync(key);
        using var reader = new StreamReader(stream);

        Assert.Equal("%PDF-1.4 real", await reader.ReadToEndAsync());
        Assert.True(await _storage.ExistsAsync(key));
    }

    [Fact]
    public async Task Exists_KeyOutsideRoot_IsFalse()
    {
        Assert.False(await _storage.ExistsAsync("../../etc/passwd"));
        Assert.False(await _storage.ExistsAsync(""));
    }

    // ---------- admin ----------

    [Fact]
    public async Task Approve_WithMissingFile_IsBlocked_AndCompanyStaysUnderReview()
    {
        await AddDocument(VerificationDocumentType.CommercialRegister, storeFile: true);
        await AddDocument(VerificationDocumentType.TaxCard, storeFile: false);

        var ex = await Assert.ThrowsAsync<ConflictException>(() => Admin().ApproveCompanyAsync(_company.Id));

        Assert.Contains("TaxCard", ex.Message);
        Assert.Contains("missing", ex.Message);
        Assert.Equal(CompanyVerificationStatus.UnderReview, _db.Companies.Single(c => c.Id == _company.Id).VerificationStatus);
    }

    [Fact]
    public async Task Approve_WithAllFilesPresent_Succeeds()
    {
        await AddDocument(VerificationDocumentType.CommercialRegister, storeFile: true);
        await AddDocument(VerificationDocumentType.TaxCard, storeFile: true);

        await Admin().ApproveCompanyAsync(_company.Id);

        Assert.Equal(CompanyVerificationStatus.Approved, _db.Companies.Single(c => c.Id == _company.Id).VerificationStatus);
    }

    [Fact]
    public async Task VerificationDetail_FlagsMissingFiles()
    {
        var present = await AddDocument(VerificationDocumentType.CommercialRegister, storeFile: true);
        var missing = await AddDocument(VerificationDocumentType.TaxCard, storeFile: false);

        var detail = await Admin().GetCompanyVerificationAsync(_company.Id);

        Assert.False(detail.Documents.Single(d => d.Id == present.Id).FileMissing);
        Assert.True(detail.Documents.Single(d => d.Id == missing.Id).FileMissing);
    }

    [Fact]
    public async Task DownloadMissingFile_ReturnsClearNotFound_NotAFakePdf()
    {
        var missing = await AddDocument(VerificationDocumentType.TaxCard, storeFile: false);

        var ex = await Assert.ThrowsAsync<NotFoundException>(() => Admin().GetDocumentStreamAsync(_company.Id, missing.Id));

        Assert.Contains("missing", ex.Message);
    }
}
