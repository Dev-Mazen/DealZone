using DealZone.Application.Common.Exceptions;
using DealZone.Application.Common.Interfaces;
using DealZone.Application.Common.Localization;
using DealZone.Application.Companies.DTOs;
using DealZone.Application.Purchasing.Validators;
using DealZone.Domain.Companies;
using DealZone.Domain.Exceptions;
using DealZone.Domain.Notifications;
using DealZone.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging;

namespace DealZone.Infrastructure.Services;

/// <summary>
/// Item 14, level 2 verification: an admin visits the supplier and records the 6-point checklist. Each point is stored
/// with its date and the admin's name. For the owner's ID only "seen and the name matches" is stored: never the image
/// and never the number. Completing a visit with all 6 points approves the supplier as FieldVerified, logged as a decision.
/// </summary>
public class FieldVerificationService : IFieldVerificationService
{
    /// <summary>Shop photo size limit (5 MB) and type (JPG/PNG checked by content, not by the file name).</summary>
    public const long MaxPhotoBytes = 5 * 1024 * 1024;
    private const string StorageFolder = "field-visits";
    private const int RequiredReferences = 3;

    private readonly DealZoneDbContext _context;
    private readonly ICurrentUser _currentUser;
    private readonly IFileStorageService _fileStorage;
    private readonly IDateTimeProvider _clock;
    private readonly INotificationService _notifications;
    private readonly ILogger<FieldVerificationService> _logger;

    public FieldVerificationService(DealZoneDbContext context, ICurrentUser currentUser, IFileStorageService fileStorage,
        IDateTimeProvider clock, INotificationService notifications, ILogger<FieldVerificationService> logger)
    {
        _context = context;
        _currentUser = currentUser;
        _fileStorage = fileStorage;
        _clock = clock;
        _notifications = notifications;
        _logger = logger;
    }

    public async Task<FieldVisitDto?> GetAsync(Guid companyId, CancellationToken cancellationToken = default)
    {
        RequireAdmin();
        var company = await LoadCompanyAsync(companyId, cancellationToken);
        var visit = await _context.SupplierFieldVisits.AsNoTracking()
            .Include(v => v.Checks)
            .Where(v => v.CompanyId == companyId)
            .OrderBy(v => v.Status) // the open visit first, else the latest completed one
            .ThenByDescending(v => v.StartedAtUtc)
            .FirstOrDefaultAsync(cancellationToken);
        return visit is null ? null : Map(visit, company);
    }

    public async Task<FieldVisitDto> RecordCheckAsync(Guid companyId, RecordFieldVisitCheckRequest request, CancellationToken cancellationToken = default)
    {
        var adminId = RequireAdmin();
        var company = await LoadCompanyAsync(companyId, cancellationToken);
        RequireSupplier(company);

        if (!Enum.TryParse<FieldVisitPoint>(request.Point, ignoreCase: true, out var point) || !Enum.IsDefined(point))
            throw new ValidationException(nameof(request.Point), "Unknown checklist point.", ErrorCodes.FieldVisitPointInvalid);

        var visit = await OpenVisitAsync(company, adminId, cancellationToken);
        var value = ValueFor(point, request, visit);

        var now = _clock.UtcNow;
        var adminName = await _context.Users.Where(u => u.Id == adminId).Select(u => u.FullName).FirstOrDefaultAsync(cancellationToken);
        var check = visit.Checks.FirstOrDefault(c => c.Point == point);
        if (check is null)
        {
            check = new SupplierFieldVisitCheck { VisitId = visit.Id, Point = point };
            visit.Checks.Add(check);
            _context.SupplierFieldVisitChecks.Add(check);
        }
        check.Passed = request.Passed;
        check.Value = value;
        check.CheckedAtUtc = now;
        check.CheckedByUserId = adminId;
        check.CheckedByName = string.IsNullOrWhiteSpace(adminName) ? "Admin" : adminName.Trim();

        if (point == FieldVisitPoint.ShopPhotoGps)
        {
            visit.Latitude = request.Latitude;
            visit.Longitude = request.Longitude;
        }
        if (point == FieldVisitPoint.Invoices && request.Passed)
            company.IssuesInvoices = request.IssuesInvoices; // the visit confirms the profile answer

        await _context.SaveChangesAsync(cancellationToken);
        return Map(visit, company);
    }

    public async Task<FieldVisitDto> UploadPhotoAsync(Guid companyId, Stream content, string fileName, long length, CancellationToken cancellationToken = default)
    {
        var adminId = RequireAdmin();
        var company = await LoadCompanyAsync(companyId, cancellationToken);
        RequireSupplier(company);

        var (extension, contentType) = ValidatePhoto(content, fileName, length);
        var visit = await OpenVisitAsync(company, adminId, cancellationToken);
        var oldKey = visit.PhotoStorageKey;
        visit.PhotoStorageKey = await _fileStorage.StoreAsync(company.Id, StorageFolder, extension, content, cancellationToken);
        visit.PhotoContentType = contentType;
        await _context.SaveChangesAsync(cancellationToken);
        if (!string.IsNullOrEmpty(oldKey))
            await _fileStorage.DeleteAsync(oldKey, cancellationToken);
        return Map(visit, company);
    }

    public async Task<FieldVisitDto> CompleteAsync(Guid companyId, CancellationToken cancellationToken = default)
    {
        var adminId = RequireAdmin();
        var company = await LoadCompanyAsync(companyId, cancellationToken);
        RequireSupplier(company);
        var visit = await _context.SupplierFieldVisits.Include(v => v.Checks)
            .FirstOrDefaultAsync(v => v.CompanyId == companyId && v.Status == FieldVisitStatus.InProgress, cancellationToken)
            ?? throw new ConflictException("There is no open field visit for this supplier.").WithCode(ErrorCodes.FieldVisitIncomplete);

        var missing = MissingPoints(visit);
        if (missing.Count > 0)
            throw new ConflictException("All 6 checklist points must pass before completing: " + string.Join(", ", missing))
                .WithCode(ErrorCodes.FieldVisitIncomplete);

        var now = _clock.UtcNow;
        visit.Status = FieldVisitStatus.Completed;
        visit.CompletedAtUtc = now;
        visit.CompletedByUserId = adminId;

        company.VerificationStatus = CompanyVerificationStatus.Approved;
        company.VerifiedAtUtc = now;
        company.VerifiedByUserId = adminId;
        company.RejectionReason = null;
        company.VerificationLevel = VerificationLevel.FieldVerified;
        _context.VerificationDecisions.Add(new VerificationDecision
        {
            CompanyId = company.Id, ReviewedByUserId = adminId, Decision = CompanyVerificationStatus.Approved,
            Reason = "field-visit", DecidedAtUtc = now, Level = VerificationLevel.FieldVerified,
        });

        await _context.SaveChangesAsync(cancellationToken);
        await _notifications.CreateLocalizedNotificationsForCompanyMembersAsync(
            company.Id, null, NotificationType.CompanyVerificationApproved,
            new LocalizedText("notif.verification.fieldVerified"), "Company", company.Id,
            $"field_verified_{visit.Id}", cancellationToken);
        _logger.LogInformation("Admin {AdminId} field-verified supplier {CompanyId} (visit {VisitId}).", adminId, companyId, visit.Id);
        return Map(visit, company);
    }

    public async Task<(Stream Content, string ContentType)?> GetPhotoAsync(Guid companyId, CancellationToken cancellationToken = default)
    {
        RequireAdmin();
        var visit = await _context.SupplierFieldVisits.AsNoTracking()
            .Where(v => v.CompanyId == companyId && v.PhotoStorageKey != null)
            .OrderBy(v => v.Status).ThenByDescending(v => v.StartedAtUtc)
            .FirstOrDefaultAsync(cancellationToken);
        if (visit?.PhotoStorageKey is null) return null;
        var stream = await _fileStorage.RetrieveAsync(visit.PhotoStorageKey, cancellationToken);
        return (stream, visit.PhotoContentType ?? "image/jpeg");
    }

    // -------------------------------------------------------------------------

    private static string? ValueFor(FieldVisitPoint point, RecordFieldVisitCheckRequest r, SupplierFieldVisit visit)
    {
        var text = string.IsNullOrWhiteSpace(r.Value) ? null : r.Value.Trim();
        switch (point)
        {
            case FieldVisitPoint.OwnerIdentity:
                // Never store the national ID image or number: the point is only "seen and the name matches".
                if (text is not null)
                    throw new ValidationException(nameof(r.Value), "Do not enter the ID number or any ID data. Only tick that it was seen and the name matches.", ErrorCodes.FieldVisitOwnerIdNoData);
                return null;

            case FieldVisitPoint.ShopPhotoGps:
                if (r.Passed)
                {
                    if (r.Latitude is not { } lat || r.Longitude is not { } lng || lat is < -90 or > 90 || lng is < -180 or > 180 || (lat == 0 && lng == 0))
                        throw new ValidationException(nameof(r.Latitude), "Enter the shop's GPS coordinates.", ErrorCodes.FieldVisitGpsInvalid);
                    if (string.IsNullOrEmpty(visit.PhotoStorageKey))
                        throw new ValidationException("Photo", "Upload the shop photo first.", ErrorCodes.FieldVisitPhotoRequired);
                }
                return null;

            case FieldVisitPoint.YearsActive:
                if (!int.TryParse(text, out var years) || years < 0 || years > 150)
                    throw new ValidationException(nameof(r.Value), "Enter the years active as a number.", ErrorCodes.FieldVisitYearsInvalid);
                return years.ToString(System.Globalization.CultureInfo.InvariantCulture);

            case FieldVisitPoint.CustomerReferences:
                var names = (text ?? string.Empty).Split(['\n', '|', '،', ','], StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries);
                if (r.Passed && names.Length < RequiredReferences)
                    throw new ValidationException(nameof(r.Value), "Enter the 3 customer references (business names).", ErrorCodes.FieldVisitReferencesRequired);
                var joined = string.Join(" | ", names);
                CheckNote(joined);
                return joined.Length == 0 ? null : joined;

            case FieldVisitPoint.Sample:
                CheckNote(text);
                return text;

            case FieldVisitPoint.Invoices:
                if (r.Passed && r.IssuesInvoices is null)
                    throw new ValidationException(nameof(r.IssuesInvoices), "Choose whether the supplier issues invoices.", ErrorCodes.FieldVisitInvoicesAnswer);
                return r.IssuesInvoices is null ? null : r.IssuesInvoices.Value ? "yes" : "no";

            default:
                throw new ValidationException(nameof(r.Point), "Unknown checklist point.", ErrorCodes.FieldVisitPointInvalid);
        }
    }

    /// <summary>References and sample notes are business data only: no phone numbers, emails or links.</summary>
    private static void CheckNote(string? text)
    {
        if (text is null) return;
        if (text.Length > NegotiationNote.MaxLength)
            throw new ValidationException("Value", NegotiationNote.TooLongMessage, ErrorCodes.NegotiationNoteTooLong);
        if (NegotiationNote.ContainsContactInfo(text))
            throw new ValidationException("Value", NegotiationNote.ContactInfoMessage, ErrorCodes.NegotiationNoteContact);
    }

    /// <summary>Images only (JPG/PNG by content), at most <see cref="MaxPhotoBytes"/>.</summary>
    public static (string Extension, string ContentType) ValidatePhoto(Stream content, string fileName, long length)
    {
        if (length <= 0)
            throw new ValidationException("Photo", "Upload the shop photo.", ErrorCodes.FieldVisitPhotoRequired);
        var (extension, contentType) = PaymentReceiptService.ValidateFile(content, fileName, length, MaxPhotoBytes);
        if (extension == ".pdf")
            throw new ValidationException("Photo", "The shop photo must be a JPG or PNG image.", ErrorCodes.FieldVisitPhotoType);
        return (extension, contentType);
    }

    private static List<string> MissingPoints(SupplierFieldVisit visit)
    {
        var missing = Enum.GetValues<FieldVisitPoint>()
            .Where(p => !visit.Checks.Any(c => c.Point == p && c.Passed))
            .Select(p => p.ToString())
            .ToList();
        if (string.IsNullOrEmpty(visit.PhotoStorageKey) && !missing.Contains(nameof(FieldVisitPoint.ShopPhotoGps)))
            missing.Add(nameof(FieldVisitPoint.ShopPhotoGps));
        return missing;
    }

    private async Task<SupplierFieldVisit> OpenVisitAsync(Company company, Guid adminId, CancellationToken cancellationToken)
    {
        var visit = await _context.SupplierFieldVisits.Include(v => v.Checks)
            .FirstOrDefaultAsync(v => v.CompanyId == company.Id && v.Status == FieldVisitStatus.InProgress, cancellationToken);
        if (visit is not null) return visit;
        visit = new SupplierFieldVisit { CompanyId = company.Id, StartedAtUtc = _clock.UtcNow, StartedByUserId = adminId };
        _context.SupplierFieldVisits.Add(visit);
        return visit;
    }

    private async Task<Company> LoadCompanyAsync(Guid companyId, CancellationToken cancellationToken) =>
        await _context.Companies.FirstOrDefaultAsync(c => c.Id == companyId, cancellationToken)
        ?? throw new NotFoundException($"Company {companyId} not found.");

    private static void RequireSupplier(Company company)
    {
        if (company.CompanyType != CompanyType.Supplier)
            throw new ConflictException("Field visits are for suppliers.").WithCode(ErrorCodes.FieldVisitSupplierOnly);
    }

    private Guid RequireAdmin()
    {
        if (!_currentUser.IsSystemAdmin || _currentUser.Id is not { } id)
            throw new ForbiddenException("Only platform admins can record field visits.");
        return id;
    }

    private static FieldVisitDto Map(SupplierFieldVisit v, Company company) => new(
        v.Id, v.CompanyId, v.Status.ToString(), v.StartedAtUtc, v.CompletedAtUtc,
        !string.IsNullOrEmpty(v.PhotoStorageKey), v.Latitude, v.Longitude,
        v.Checks.OrderBy(c => c.Point).Select(c => new FieldVisitCheckDto(c.Point.ToString(), c.Passed, c.Value, c.CheckedAtUtc, c.CheckedByName)).ToList(),
        v.Status == FieldVisitStatus.Completed ? [] : MissingPoints(v),
        company.VerificationLevel.ToString());
}
