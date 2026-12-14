using DealZone.Application.Common.Exceptions;
using DealZone.Application.Common.Localization;
using DealZone.Application.Common.Interfaces;
using DealZone.Application.Verification.DTOs;
using DealZone.Domain.Companies;
using DealZone.Domain.Exceptions;
using DealZone.Domain.Notifications;
using DealZone.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging;

namespace DealZone.Infrastructure.Services;

/// <summary>
/// Handles company-side verification-document operations:
/// upload, status query, delete, and submission for admin review.
/// </summary>
public class VerificationService : IVerificationService
{
    private readonly DealZoneDbContext _context;
    private readonly ICurrentUser _currentUser;
    private readonly IFileStorageService _fileStorage;
    private readonly INotificationService _notificationService;
    private readonly IDateTimeProvider _dateTimeProvider;
    private readonly ILogger<VerificationService> _logger;

    private readonly IUploadValidator _uploads;

    public VerificationService(
        DealZoneDbContext context,
        ICurrentUser currentUser,
        IFileStorageService fileStorage,
        INotificationService notificationService,
        IDateTimeProvider dateTimeProvider,
        IUploadValidator uploads,
        ILogger<VerificationService> logger)
    {
        _uploads = uploads;
        _context = context;
        _currentUser = currentUser;
        _fileStorage = fileStorage;
        _notificationService = notificationService;
        _dateTimeProvider = dateTimeProvider;
        _logger = logger;
    }

    // -------------------------------------------------------------------------
    // Upload
    // -------------------------------------------------------------------------

    public async Task<UploadDocumentResponse> UploadDocumentAsync(
        int documentType,
        Stream stream,
        string fileName,
        string contentType,
        long length,
        CancellationToken cancellationToken = default)
    {
        var companyId = await RequireCompanyIdAsync(cancellationToken);
        var userId = RequireUserId();

        var company = await GetCompanyAsync(companyId, cancellationToken);
        RequireCompleteProfile(company);

        // Validate document type
        if (!Enum.IsDefined(typeof(VerificationDocumentType), documentType))
            throw new ValidationException(
                "DocumentType", $"Invalid document type: {documentType}.");

        var docType = (VerificationDocumentType)documentType;

        var alreadyUploaded = await _context.VerificationDocuments
            .AnyAsync(d => d.CompanyId == companyId && d.DocumentType == docType, cancellationToken);
        GuardUploadAllowed(company, docType, alreadyUploaded);

        // Validate file
        var (extension, resolvedMime) = _uploads.ValidateDocument(UploadKind.Verification, stream, fileName, length);

        var storageKey = await _fileStorage.StoreAsync(
            companyId, docType.ToString(), extension, stream, cancellationToken);

        // Upsert: one document per type per company (replace if already exists in editable state)
        var existing = await _context.VerificationDocuments
            .FirstOrDefaultAsync(d => d.CompanyId == companyId && d.DocumentType == docType, cancellationToken);

        if (existing is not null)
        {
            // Delete old file from storage (fire-and-forget — do not block on it)
            _ = _fileStorage.DeleteAsync(existing.StorageKey, CancellationToken.None);

            existing.FileName = fileName;
            existing.StorageKey = storageKey;
            existing.ContentType = resolvedMime;
            existing.FileSizeBytes = length;
            existing.UploadedAtUtc = _dateTimeProvider.UtcNow;
            existing.UploadedByUserId = userId;
            existing.Status = VerificationDocumentStatus.Pending;
            existing.RejectionReason = null;
            existing.ReviewedAtUtc = null;
            existing.ReviewedByUserId = null;
        }
        else
        {
            var doc = new VerificationDocument
            {
                CompanyId = companyId,
                DocumentType = docType,
                FileName = fileName,
                StorageKey = storageKey,
                ContentType = resolvedMime,
                FileSizeBytes = length,
                UploadedAtUtc = _dateTimeProvider.UtcNow,
                UploadedByUserId = userId,
                Status = VerificationDocumentStatus.Pending
            };
            _context.VerificationDocuments.Add(doc);
            existing = doc;
        }

        await _context.SaveChangesAsync(cancellationToken);

        _logger.LogInformation(
            "Company {CompanyId} uploaded verification document type {DocType}", companyId, docType);

        return new UploadDocumentResponse(
            existing.Id,
            existing.DocumentType.ToString(),
            existing.FileName,
            existing.FileSizeBytes,
            existing.Status.ToString(),
            existing.UploadedAtUtc);
    }

    // -------------------------------------------------------------------------
    // Status
    // -------------------------------------------------------------------------

    public async Task<VerificationStatusResponse> GetVerificationStatusAsync(
        CancellationToken cancellationToken = default)
    {
        var companyId = await RequireCompanyIdAsync(cancellationToken);

        var company = await _context.Companies
            .AsNoTracking()
            .Include(c => c.VerificationDocuments)
            .Include(c => c.ContactDetails)
            .FirstOrDefaultAsync(c => c.Id == companyId, cancellationToken)
            ?? throw new NotFoundException($"Company {companyId} not found.");
        RequireCompleteProfile(company);

        var docs = company.VerificationDocuments
            .Select(d => new VerificationDocumentDto(
                d.Id,
                d.DocumentType.ToString(),
                d.FileName,
                d.FileSizeBytes,
                d.ContentType,
                d.Status.ToString(),
                d.RejectionReason,
                d.UploadedAtUtc))
            .ToList();

        var types = company.VerificationDocuments.Select(d => d.DocumentType).ToList();
        return new VerificationStatusResponse(
            company.VerificationStatus.ToString(),
            docs,
            VerificationRules.RouteFor(company.CompanyType, types).ToString(),
            company.VerificationLevel.ToString(),
            VerificationRules.MissingBaseDocuments(types).Select(t => t.ToString()).ToList(),
            company.VerificationMethod.ToString(),
            company.DocumentsVerificationStatus.ToString(),
            company.FieldVisitVerificationStatus.ToString());
    }

    // -------------------------------------------------------------------------
    // Delete
    // -------------------------------------------------------------------------

    public async Task DeleteDocumentAsync(Guid documentId, CancellationToken cancellationToken = default)
    {
        var companyId = await RequireCompanyIdAsync(cancellationToken);

        var doc = await _context.VerificationDocuments
            .FirstOrDefaultAsync(d => d.Id == documentId && d.CompanyId == companyId, cancellationToken)
            ?? throw new NotFoundException($"Document {documentId} not found.");

        var company = await GetCompanyAsync(companyId, cancellationToken);

        if (company.VerificationStatus is
            CompanyVerificationStatus.UnderReview or
            CompanyVerificationStatus.Approved or
            CompanyVerificationStatus.Rejected)
        {
            throw new ConflictException(
                $"Documents cannot be deleted while verification status is {company.VerificationStatus}.");
        }

        var storageKey = doc.StorageKey;
        _context.VerificationDocuments.Remove(doc);
        await _context.SaveChangesAsync(cancellationToken);

        await _fileStorage.DeleteAsync(storageKey, cancellationToken);

        _logger.LogInformation(
            "Company {CompanyId} deleted verification document {DocumentId}", companyId, documentId);
    }

    // -------------------------------------------------------------------------
    // Submit for review
    // -------------------------------------------------------------------------

    public async Task SubmitForReviewAsync(SubmitVerificationRequest? request = null, CancellationToken cancellationToken = default)
    {
        var companyId = await RequireCompanyIdAsync(cancellationToken);
        var company = await GetCompanyAsync(companyId, cancellationToken);
        RequireCompleteProfile(company);

        if (company.VerificationStatus is not (CompanyVerificationStatus.Pending or CompanyVerificationStatus.ChangesRequired))
        {
            throw new ConflictException(
                $"Cannot submit for review. Current status: {company.VerificationStatus}.");
        }

        var types = await _context.VerificationDocuments
            .Where(d => d.CompanyId == companyId)
            .Select(d => d.DocumentType)
            .ToListAsync(cancellationToken);

        // The method is chosen by the company. Without one (older clients) the old rule applies:
        // both base documents → documents review, otherwise a field visit.
        VerificationMethod method;
        if (string.IsNullOrWhiteSpace(request?.Method))
        {
            method = VerificationRules.HasBothBaseDocuments(types) ? VerificationMethod.Documents : VerificationMethod.FieldVisit;
        }
        else if (!Enum.TryParse(request.Method.Trim(), ignoreCase: true, out method)
                 || method is VerificationMethod.None || !Enum.IsDefined(method))
        {
            throw new ValidationException("Method", "Choose documents, a field visit, or both.", ErrorCodes.VerificationMethodInvalid);
        }

        // Documents (alone or with a visit) are reviewed on the commercial register + the tax card.
        if (VerificationRules.Includes(method, VerificationMethod.Documents) && !VerificationRules.HasBothBaseDocuments(types))
        {
            throw new ValidationException("Documents",
                "Upload the commercial register and the tax card to be verified on documents, or choose a field visit.",
                ErrorCodes.VerificationDocumentRequired);
        }

        // Each selected method moves to review independently; an approved one keeps its result.
        // A method that is not selected is reset unless it was already approved (and is then ignored).
        company.VerificationMethod = method;
        company.DocumentsVerificationStatus = Next(company.DocumentsVerificationStatus, VerificationRules.Includes(method, VerificationMethod.Documents));
        company.FieldVisitVerificationStatus = Next(company.FieldVisitVerificationStatus, VerificationRules.Includes(method, VerificationMethod.FieldVisit));
        VerificationRules.Recompute(company);
        await _context.SaveChangesAsync(cancellationToken);

        await _notificationService.CreateLocalizedNotificationsForCompanyMembersAsync(
            companyId,
            [CompanyRole.Owner, CompanyRole.Admin],
            NotificationType.CompanyVerificationSubmitted,
            new LocalizedText("notif.legacy.verificationSubmitted", new Dictionary<string, string> { ["company"] = company.LegalName }),
            "Company",
            companyId,
            $"verification_submitted_{companyId}_{_dateTimeProvider.UtcNow.Ticks}",
            cancellationToken);

        _logger.LogInformation("Company {CompanyId} submitted verification for review ({Method}).", companyId, method);
    }

    private static CompanyVerificationStatus Next(CompanyVerificationStatus current, bool selected)
    {
        if (current == CompanyVerificationStatus.Approved) return current;
        if (!selected) return CompanyVerificationStatus.Pending;
        return current is CompanyVerificationStatus.Pending or CompanyVerificationStatus.ChangesRequired
            ? CompanyVerificationStatus.UnderReview
            : current;
    }

    // -------------------------------------------------------------------------
    // Helpers
    // -------------------------------------------------------------------------

    private async Task<Guid> RequireCompanyIdAsync(CancellationToken cancellationToken)
    {
        if (_currentUser.CompanyId.HasValue)
            return _currentUser.CompanyId.Value;

        var userId = RequireUserId();
        var member = await _context.CompanyMembers
            .FirstOrDefaultAsync(m => m.UserId == userId && m.IsActive, cancellationToken);

        if (member is null)
            throw new ConflictException("Complete your company information before verification.")
                .WithCode(ErrorCodes.CompanyProfileRequired);

        return member.CompanyId;
    }

    /// <summary>Verification opens only after the company's basic information is complete.</summary>
    private static void RequireCompleteProfile(Company company)
    {
        if (!CompanyProfileRules.IsComplete(company))
            throw new ConflictException("Complete your company information before verification.")
                .WithCode(ErrorCodes.CompanyProfileRequired);
    }

    private Guid RequireUserId() =>
        _currentUser.Id ?? throw new UnauthorizedException("User not authenticated.");

    private async Task<Company> GetCompanyAsync(Guid companyId, CancellationToken ct) =>
        await _context.Companies.Include(c => c.ContactDetails).FirstOrDefaultAsync(c => c.Id == companyId, ct)
        ?? throw new NotFoundException($"Company {companyId} not found.");

    private static void GuardUploadAllowed(Company company, VerificationDocumentType docType, bool alreadyUploaded)
    {
        if (company.VerificationStatus is CompanyVerificationStatus.Pending or CompanyVerificationStatus.ChangesRequired)
            return;

        // P2 A-11: a supplier can add a missing base document (CR or tax card) at any time, even while under
        // review or after a field-visit approval, so it can be verified on documents. It never replaces a file.
        var addingMissingBase = company.CompanyType == CompanyType.Supplier
            && VerificationRules.IsBaseDocument(docType)
            && !alreadyUploaded
            && (company.VerificationStatus == CompanyVerificationStatus.UnderReview
                || (company.VerificationStatus == CompanyVerificationStatus.Approved
                    && company.VerificationLevel == VerificationLevel.FieldVerified));
        if (addingMissingBase)
            return;

        throw new ConflictException(
            $"Document upload is not permitted while verification status is {company.VerificationStatus}.");
    }
}
