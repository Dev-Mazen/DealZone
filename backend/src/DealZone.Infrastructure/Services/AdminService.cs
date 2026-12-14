using DealZone.Application.Common.Exceptions;
using System.Text;
using DealZone.Application.Common.Privacy;
using DealZone.Domain.Rfqs;
using DealZone.Domain.Offers;
using DealZone.Domain.Deals;
using DealZone.Application.Admin.DTOs;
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
/// Admin-only operations: company verification review workflow.
/// </summary>
public class AdminService : IAdminService
{
    private readonly DealZoneDbContext _context;
    private readonly ICurrentUser _currentUser;
    private readonly IFileStorageService _fileStorage;
    private readonly IEmailService _emailService;
    private readonly INotificationService _notificationService;
    private readonly IDateTimeProvider _dateTimeProvider;
    private readonly ILogger<AdminService> _logger;

    public AdminService(
        DealZoneDbContext context,
        ICurrentUser currentUser,
        IFileStorageService fileStorage,
        IEmailService emailService,
        INotificationService notificationService,
        IDateTimeProvider dateTimeProvider,
        ILogger<AdminService> logger)
    {
        _context = context;
        _currentUser = currentUser;
        _fileStorage = fileStorage;
        _emailService = emailService;
        _notificationService = notificationService;
        _dateTimeProvider = dateTimeProvider;
        _logger = logger;
    }

    // -------------------------------------------------------------------------
    // Queries
    // -------------------------------------------------------------------------

    public async Task<IReadOnlyList<PendingCompanyDto>> GetPendingCompaniesAsync(
        CancellationToken cancellationToken = default)
    {
        var statuses = new[]
        {
            CompanyVerificationStatus.UnderReview,
            CompanyVerificationStatus.ChangesRequired
        };

        var companies = await _context.Companies
            .AsNoTracking()
            .Where(c => statuses.Contains(c.VerificationStatus))
            .OrderBy(c => c.CreatedAtUtc)
            .Select(c => new
            {
                c.Id, c.LegalName, c.TradeName, c.IndustrySector, c.Governorate, c.City,
                c.VerificationStatus, c.CompanyType, c.CreatedAtUtc,
                c.VerificationMethod, c.DocumentsVerificationStatus, c.FieldVisitVerificationStatus,
                DocCount = c.VerificationDocuments.Count,
                Types = c.VerificationDocuments.Select(d => d.DocumentType).ToList(),
            })
            .ToListAsync(cancellationToken);

        // P2 A-11: each request shows its route (documents review or field-visit candidate).
        return companies.Select(c => new PendingCompanyDto(
                c.Id,
                c.LegalName,
                c.TradeName,
                c.IndustrySector,
                c.Governorate,
                c.City,
                c.VerificationStatus.ToString(),
                c.DocCount,
                c.CreatedAtUtc,
                RouteName(c.VerificationMethod, c.CompanyType, c.Types),
                c.CompanyType.ToString(),
                c.VerificationMethod.ToString(),
                c.DocumentsVerificationStatus.ToString(),
                c.FieldVisitVerificationStatus.ToString()))
            .ToList();
    }

    public async Task<CompanyVerificationDetailDto> GetCompanyVerificationAsync(
        Guid companyId,
        CancellationToken cancellationToken = default)
    {
        var company = await _context.Companies
            .AsNoTracking()
            .Include(c => c.VerificationDocuments)
            .Include(c => c.VerificationDecisions)
                .ThenInclude(d => d.ReviewedByUser)
            .FirstOrDefaultAsync(c => c.Id == companyId, cancellationToken)
            ?? throw new NotFoundException($"Company {companyId} not found.");

        var docs = new List<VerificationDocumentDto>();
        foreach (var d in company.VerificationDocuments)
        {
            var fileMissing = !await _fileStorage.ExistsAsync(d.StorageKey, cancellationToken);
            docs.Add(new VerificationDocumentDto(
                d.Id,
                d.DocumentType.ToString(),
                d.FileName,
                d.FileSizeBytes,
                d.ContentType,
                d.Status.ToString(),
                d.RejectionReason,
                d.UploadedAtUtc,
                fileMissing));
        }

        var decisions = company.VerificationDecisions
            .OrderBy(d => d.DecidedAtUtc)
            .Select(d => new VerificationDecisionDto(
                d.Id,
                d.Decision.ToString(),
                d.Reason,
                d.ReviewedByUser.Email,
                d.DecidedAtUtc,
                DealZone.Application.Auth.DTOs.AvatarUrl.FromKey(d.ReviewedByUser.AvatarKey),
                d.ReviewedByUserId,
                d.Level?.ToString()))
            .ToList();

        return new CompanyVerificationDetailDto(
            company.Id,
            company.LegalName,
            company.TradeName,
            company.VerificationStatus.ToString(),
            company.RejectionReason,
            docs,
            decisions,
            company.CompanyType.ToString(),
            company.VerificationLevel.ToString(),
            RouteName(company.VerificationMethod, company.CompanyType, company.VerificationDocuments.Select(d => d.DocumentType)),
            VerificationRules.MissingBaseDocuments(company.VerificationDocuments.Select(d => d.DocumentType)).Select(t => t.ToString()).ToList(),
            SupplierProfileRules.YearsActive(company.EstablishedYear, _dateTimeProvider.UtcNow),
            EffectiveMethod(company).ToString(),
            company.DocumentsVerificationStatus.ToString(),
            company.FieldVisitVerificationStatus.ToString());
    }

    // -------------------------------------------------------------------------
    // Decisions
    // -------------------------------------------------------------------------

    /// <summary>Approves the documents method. A field visit is approved by completing the visit.</summary>
    public async Task ApproveCompanyAsync(Guid companyId, CancellationToken cancellationToken = default)
    {
        var adminId = RequireAdminId();
        var company = await GetCompanyWithDocumentsAsync(companyId, cancellationToken);
        var types = company.VerificationDocuments.Select(d => d.DocumentType).ToList();
        VerificationRules.EnsureMethod(company, types);

        if (company.VerificationStatus == CompanyVerificationStatus.Approved
            || company.DocumentsVerificationStatus == CompanyVerificationStatus.Approved)
            throw new ConflictException("Company is already verified and approved.");

        // Documents are approved only for a company that chose them, with both base documents.
        if (!VerificationRules.Includes(company.VerificationMethod, VerificationMethod.Documents)
            || !VerificationRules.HasBothBaseDocuments(types))
            throw new ConflictException("Cannot approve on documents: the commercial register and the tax card are both needed. Complete a field visit instead.").WithCode(ErrorCodes.VerificationFieldVisitRequired);

        // Every uploaded document must physically exist; never approve on a missing file.
        var missing = new List<string>();
        foreach (var doc in company.VerificationDocuments)
        {
            if (!await _fileStorage.ExistsAsync(doc.StorageKey, cancellationToken))
                missing.Add(doc.DocumentType.ToString());
        }

        if (missing.Count > 0)
            throw new ConflictException(
                $"Cannot approve: the file for {string.Join(", ", missing)} is missing from storage. Ask the company to upload it again.").WithCode(ErrorCodes.VerificationFileMissing);

        var now = _dateTimeProvider.UtcNow;
        company.DocumentsVerificationStatus = CompanyVerificationStatus.Approved;
        foreach (var doc in company.VerificationDocuments)
            doc.Status = VerificationDocumentStatus.Approved;

        VerificationRules.Recompute(company);
        var fullyApproved = company.VerificationStatus == CompanyVerificationStatus.Approved;
        if (fullyApproved)
        {
            company.VerifiedAtUtc = now;
            company.VerifiedByUserId = adminId;
            company.RejectionReason = null;
        }

        // Partial approval (documents done, visit still open) is logged with the method; the badge level only appears
        // once every selected method is approved.
        AppendDecision(company, adminId, CompanyVerificationStatus.Approved, reason: fullyApproved ? null : "documents", now);

        await _context.SaveChangesAsync(cancellationToken);

        if (!fullyApproved)
        {
            _logger.LogInformation("Admin {AdminId} approved documents of company {CompanyId}; field visit still open.", adminId, companyId);
            return;
        }

        // Notify company members
        await _notificationService.CreateNotificationsForCompanyMembersAsync(
            company.Id,
            null,
            NotificationType.CompanyVerificationApproved,
            "Company Verification Approved",
            $"Your company '{company.LegalName}' has been verified and approved on DealZone.",
            "Company",
            company.Id,
            $"verification_approved_{company.Id}_{now.Ticks}",
            cancellationToken);

        // Notify company owner
        await NotifyOwnerAsync(company, "Approved", reason: null, cancellationToken);

        _logger.LogInformation("Admin {AdminId} approved company {CompanyId}.", adminId, companyId);
    }

    public async Task RejectCompanyAsync(
        Guid companyId,
        string reason,
        string? track = null,
        CancellationToken cancellationToken = default)
    {
        var adminId = RequireAdminId();
        var company = await GetCompanyWithDocumentsAsync(companyId, cancellationToken);
        var targets = ResolveTargets(company, track);

        var now = _dateTimeProvider.UtcNow;
        foreach (var t in targets)
        {
            if (t == VerificationMethod.Documents)
            {
                company.DocumentsVerificationStatus = CompanyVerificationStatus.Rejected;
                foreach (var doc in company.VerificationDocuments)
                    doc.Status = VerificationDocumentStatus.Rejected;
            }
            else
            {
                company.FieldVisitVerificationStatus = CompanyVerificationStatus.Rejected;
            }
        }

        VerificationRules.Recompute(company);
        company.RejectionReason = reason;
        company.VerifiedByUserId = adminId;

        AppendDecision(company, adminId, CompanyVerificationStatus.Rejected, reason, now);

        await _context.SaveChangesAsync(cancellationToken);

        await _notificationService.CreateNotificationsForCompanyMembersAsync(
            company.Id,
            null,
            NotificationType.CompanyVerificationRejected,
            "Company Verification Rejected",
            $"Your company '{company.LegalName}' verification was rejected. Reason: {reason}",
            "Company",
            company.Id,
            $"verification_rejected_{company.Id}_{now.Ticks}",
            cancellationToken);

        await NotifyOwnerAsync(company, "Rejected", reason, cancellationToken);

        _logger.LogInformation("Admin {AdminId} rejected company {CompanyId}.", adminId, companyId);
    }

    public async Task RequestChangesAsync(
        Guid companyId,
        string reason,
        string? track = null,
        CancellationToken cancellationToken = default)
    {
        var adminId = RequireAdminId();
        var company = await GetCompanyWithDocumentsAsync(companyId, cancellationToken);
        if (company.VerificationStatus == CompanyVerificationStatus.Approved)
            throw new ConflictException("Company is already approved. Cannot request changes.");
        var targets = ResolveTargets(company, track, allowRejected: true);

        var now = _dateTimeProvider.UtcNow;
        foreach (var t in targets)
        {
            if (t == VerificationMethod.Documents) company.DocumentsVerificationStatus = CompanyVerificationStatus.ChangesRequired;
            else company.FieldVisitVerificationStatus = CompanyVerificationStatus.ChangesRequired;
        }

        VerificationRules.Recompute(company);
        company.RejectionReason = reason;

        AppendDecision(company, adminId, CompanyVerificationStatus.ChangesRequired, reason, now);

        await _context.SaveChangesAsync(cancellationToken);

        await _notificationService.CreateNotificationsForCompanyMembersAsync(
            company.Id,
            null,
            NotificationType.CompanyVerificationChangesRequested,
            "Company Verification Changes Requested",
            $"Changes are required for your company '{company.LegalName}' verification. Reason: {reason}",
            "Company",
            company.Id,
            $"verification_changes_{company.Id}_{now.Ticks}",
            cancellationToken);

        await NotifyOwnerAsync(company, "ChangesRequired", reason, cancellationToken);

        _logger.LogInformation(
            "Admin {AdminId} requested changes for company {CompanyId}.", adminId, companyId);
    }

    /// <summary>
    /// The methods a decision applies to: the requested one (or every selected one), never an approved method,
    /// and only a method the company actually chose.
    /// </summary>
    private static List<VerificationMethod> ResolveTargets(Company company, string? track, bool allowRejected = false)
    {
        VerificationRules.EnsureMethod(company, company.VerificationDocuments.Select(d => d.DocumentType));

        var requested = VerificationMethod.Both;
        if (!string.IsNullOrWhiteSpace(track))
        {
            if (!Enum.TryParse(track.Trim(), ignoreCase: true, out requested)
                || requested is not (VerificationMethod.Documents or VerificationMethod.FieldVisit))
                throw new ValidationException("Track", "Choose the documents or the field visit.", ErrorCodes.VerificationTrackInvalid);
        }

        var targets = new List<VerificationMethod>();
        if (VerificationRules.Includes(requested, VerificationMethod.Documents)
            && VerificationRules.Includes(company.VerificationMethod, VerificationMethod.Documents)
            && Open(company.DocumentsVerificationStatus, allowRejected))
            targets.Add(VerificationMethod.Documents);
        if (VerificationRules.Includes(requested, VerificationMethod.FieldVisit)
            && VerificationRules.Includes(company.VerificationMethod, VerificationMethod.FieldVisit)
            && Open(company.FieldVisitVerificationStatus, allowRejected))
            targets.Add(VerificationMethod.FieldVisit);

        if (targets.Count == 0)
            throw new ConflictException("There is nothing left to decide for this verification method.").WithCode(ErrorCodes.VerificationNothingToDecide);
        return targets;
    }

    private static bool Open(CompanyVerificationStatus s, bool allowRejected) =>
        s != CompanyVerificationStatus.Approved && (allowRejected || s != CompanyVerificationStatus.Rejected);

    /// <summary>Method for display: the stored one, or the one an older company would get.</summary>
    private static VerificationMethod EffectiveMethod(Company company)
    {
        if (company.VerificationMethod != VerificationMethod.None) return company.VerificationMethod;
        return VerificationRules.RouteFor(company.CompanyType, company.VerificationDocuments.Select(d => d.DocumentType)) == VerificationRoute.Documents
            ? VerificationMethod.Documents
            : VerificationMethod.FieldVisit;
    }

    private static string RouteName(VerificationMethod stored, CompanyType type, IEnumerable<VerificationDocumentType> uploaded)
    {
        if (stored == VerificationMethod.Both) return "Both";
        if (stored != VerificationMethod.None) return stored.ToString();
        return VerificationRules.RouteFor(type, uploaded).ToString();
    }

    // -------------------------------------------------------------------------
    // Document streaming
    // -------------------------------------------------------------------------

    public async Task<(Stream stream, string contentType, string fileName)> GetDocumentStreamAsync(
        Guid companyId,
        Guid documentId,
        CancellationToken cancellationToken = default)
    {
        var doc = await _context.VerificationDocuments
            .AsNoTracking()
            .FirstOrDefaultAsync(d => d.Id == documentId && d.CompanyId == companyId, cancellationToken)
            ?? throw new NotFoundException($"Document {documentId} not found for company {companyId}.");

        Stream stream;
        try
        {
            stream = await _fileStorage.RetrieveAsync(doc.StorageKey, cancellationToken);
        }
        catch (FileNotFoundException)
        {
            throw new NotFoundException("The document file is missing from storage. Ask the company to upload it again.").WithCode(ErrorCodes.VerificationDocumentFileMissing);
        }

        return (stream, doc.ContentType, doc.FileName);
    }

    // -------------------------------------------------------------------------
    // Helpers
    // -------------------------------------------------------------------------

    private Guid RequireAdminId() =>
        _currentUser.Id ?? throw new UnauthorizedAccessException("Admin user not authenticated.");

    private async Task<Company> GetCompanyWithDocumentsAsync(Guid companyId, CancellationToken ct) =>
        await _context.Companies
            .Include(c => c.VerificationDocuments)
            .Include(c => c.PrimaryContactUser)
            .FirstOrDefaultAsync(c => c.Id == companyId, ct)
        ?? throw new NotFoundException($"Company {companyId} not found.");

    private void AppendDecision(
        Company company,
        Guid adminId,
        CompanyVerificationStatus decision,
        string? reason,
        DateTimeOffset now)
    {
        var record = new VerificationDecision
        {
            CompanyId = company.Id,
            ReviewedByUserId = adminId,
            Decision = decision,
            Reason = reason,
            DecidedAtUtc = now,
            Level = company.VerificationLevel, // every level change is logged with the decision
        };
        _context.VerificationDecisions.Add(record);
    }

    private async Task NotifyOwnerAsync(
        Company company,
        string decision,
        string? reason,
        CancellationToken ct)
    {
        try
        {
            await _emailService.SendVerificationDecisionAsync(
                company.PrimaryContactUser.Email,
                company.LegalName,
                decision,
                reason,
                ct);
        }
        catch (Exception ex)
        {
            // Email delivery failure must not roll back the decision
            _logger.LogWarning(ex,
                "Failed to send verification decision email to {Email}", LogMask.Email(company.PrimaryContactUser.Email));
        }
    }

    // -------------------------------------------------------------------------
    // Analytics & Reports
    // -------------------------------------------------------------------------

    /// <summary>
    /// P2 L-01: one rule for "traded volume" everywhere (total and per month): the PO is confirmed by both parties
    /// and the order is not cancelled, disputed or legacy.
    /// </summary>
    internal static bool CountsAsTradedVolume(OrderStatus status, bool poConfirmedByBoth) =>
        poConfirmedByBoth && status is OrderStatus.Confirmed or OrderStatus.DepositPaid or OrderStatus.Delivered
            or OrderStatus.Completed or OrderStatus.Rated;

    public async Task<AdminAnalyticsResponse> GetAnalyticsAsync(
        DateTimeOffset? fromDate = null,
        DateTimeOffset? toDate = null,
        CancellationToken cancellationToken = default)
    {
        // P2 L-01: the date filter applies to every KPI (by each record's creation/submission date).
        // P2 S-06: grouped queries instead of one COUNT per number (about 50 round trips → 12).

        // 1. Companies
        var companiesQuery = _context.Companies.AsNoTracking();
        if (fromDate.HasValue) companiesQuery = companiesQuery.Where(c => c.CreatedAtUtc >= fromDate.Value);
        if (toDate.HasValue) companiesQuery = companiesQuery.Where(c => c.CreatedAtUtc <= toDate.Value);
        var companyByStatus = await companiesQuery
            .GroupBy(c => c.VerificationStatus)
            .Select(g => new { Status = g.Key, Count = g.Count() })
            .ToListAsync(cancellationToken);
        int CompanyCount(CompanyVerificationStatus s) => companyByStatus.Where(x => x.Status == s).Sum(x => x.Count);

        // 2. RFQs
        var rfqsQuery = _context.Rfqs.AsNoTracking().Where(r => !r.IsDeleted);
        if (fromDate.HasValue) rfqsQuery = rfqsQuery.Where(r => r.CreatedAtUtc >= fromDate.Value);
        if (toDate.HasValue) rfqsQuery = rfqsQuery.Where(r => r.CreatedAtUtc <= toDate.Value);
        var rfqByStatus = await rfqsQuery
            .GroupBy(r => r.Status)
            .Select(g => new { Status = g.Key, Count = g.Count() })
            .ToListAsync(cancellationToken);
        int RfqCount(RfqStatus s) => rfqByStatus.Where(x => x.Status == s).Sum(x => x.Count);

        // 3. Offers
        var offersQuery = _context.Offers.AsNoTracking();
        if (fromDate.HasValue) offersQuery = offersQuery.Where(o => o.SubmittedAtUtc >= fromDate.Value);
        if (toDate.HasValue) offersQuery = offersQuery.Where(o => o.SubmittedAtUtc <= toDate.Value);
        var offerByStatus = await offersQuery
            .GroupBy(o => o.Status)
            .Select(g => new { Status = g.Key, Count = g.Count() })
            .ToListAsync(cancellationToken);
        int OfferCount(params OfferStatus[] s) => offerByStatus.Where(x => s.Contains(x.Status)).Sum(x => x.Count);

        // Active buyers / suppliers in the period: companies that sent an RFQ / a quote.
        var buyerCompaniesCount = await rfqsQuery.Select(r => r.BuyerCompanyId).Distinct().CountAsync(cancellationToken);
        var supplierCompaniesCount = await offersQuery.Select(o => o.SupplierCompanyId).Distinct().CountAsync(cancellationToken);

        // 4. Deals: one grouped query gives every count and the volume.
        var dealsQuery = _context.Deals.AsNoTracking();
        if (fromDate.HasValue) dealsQuery = dealsQuery.Where(d => d.CreatedAtUtc >= fromDate.Value);
        if (toDate.HasValue) dealsQuery = dealsQuery.Where(d => d.CreatedAtUtc <= toDate.Value);
        var dealGroups = await dealsQuery
            .GroupBy(d => new { d.Status, Both = d.ConfirmedByBuyerAtUtc != null && d.ConfirmedBySupplierAtUtc != null })
            .Select(g => new { g.Key.Status, g.Key.Both, Count = g.Count(), Volume = g.Sum(d => d.AgreedPrice) })
            .ToListAsync(cancellationToken);
        int DealCount(Func<OrderStatus, bool, bool> match) => dealGroups.Where(x => match(x.Status, x.Both)).Sum(x => x.Count);

        var totalVolume = dealGroups.Where(x => CountsAsTradedVolume(x.Status, x.Both)).Sum(x => x.Volume);

        // 5. Disputes. The table has no creation date, so these are always all-time totals.
        var disputeByStatus = await _context.DealDisputes.AsNoTracking()
            .GroupBy(d => d.Status)
            .Select(g => new { Status = g.Key, Count = g.Count() })
            .ToListAsync(cancellationToken);
        int DisputeCount(params DisputeStatus[] s) => disputeByStatus.Where(x => s.Contains(x.Status)).Sum(x => x.Count);

        var kpis = new PlatformOverviewKpiDto(
            companyByStatus.Sum(x => x.Count),
            CompanyCount(CompanyVerificationStatus.Approved),
            CompanyCount(CompanyVerificationStatus.Pending),
            CompanyCount(CompanyVerificationStatus.ChangesRequired),
            CompanyCount(CompanyVerificationStatus.Rejected),
            buyerCompaniesCount,
            supplierCompaniesCount,
            rfqByStatus.Sum(x => x.Count),
            RfqCount(RfqStatus.Published),
            RfqCount(RfqStatus.Closed),
            RfqCount(RfqStatus.Draft),
            offerByStatus.Sum(x => x.Count),
            OfferCount(OfferStatus.Submitted, OfferStatus.UnderReview),
            OfferCount(OfferStatus.Accepted),
            OfferCount(OfferStatus.Rejected),
            dealGroups.Sum(x => x.Count),
            // "awaiting" = PO not yet confirmed by both, "confirmed" = confirmed by both, "in progress" = deposit paid / delivered.
            DealCount((s, both) => s == OrderStatus.Confirmed && !both),
            DealCount((s, both) => s == OrderStatus.Confirmed && both),
            DealCount((s, _) => s is OrderStatus.DepositPaid or OrderStatus.Delivered or OrderStatus.Legacy),
            DealCount((s, _) => s is OrderStatus.Completed or OrderStatus.Rated),
            DealCount((s, _) => s == OrderStatus.Cancelled),
            DealCount((s, _) => s == OrderStatus.Disputed),
            totalVolume,
            disputeByStatus.Sum(x => x.Count),
            DisputeCount(DisputeStatus.Open, DisputeStatus.UnderReview),
            DisputeCount(DisputeStatus.Resolved));

        // 6. Sector distribution (same date filter)
        var sectorGroups = await companiesQuery
            .GroupBy(c => c.IndustrySector)
            .Select(g => new { Sector = g.Key, Count = g.Count() })
            .ToListAsync(cancellationToken);

        var rfqSectorGroups = await rfqsQuery
            .Where(r => r.BuyerCompany != null)
            .GroupBy(r => r.BuyerCompany!.IndustrySector)
            .Select(g => new { Sector = g.Key, Count = g.Count() })
            .ToListAsync(cancellationToken);

        var allSectors = sectorGroups.Select(s => s.Sector)
            .Union(rfqSectorGroups.Select(r => r.Sector))
            .Where(s => !string.IsNullOrWhiteSpace(s))
            .Distinct()
            .ToList();

        var sectors = allSectors.Select(s => new SectorDistributionDto(
            s,
            sectorGroups.FirstOrDefault(x => x.Sector == s)?.Count ?? 0,
            rfqSectorGroups.FirstOrDefault(x => x.Sector == s)?.Count ?? 0
        )).ToList();

        // 7. Timeline: always the last 6 calendar months (UTC), one grouped query per table.
        // P2 T-08: the server sends the month's start date; the frontend writes the month name in the user's language.
        var now = _dateTimeProvider.UtcNow;
        var thisMonth = new DateTimeOffset(now.Year, now.Month, 1, 0, 0, 0, TimeSpan.Zero);
        var windowStart = thisMonth.AddMonths(-5);
        var windowEnd = thisMonth.AddMonths(1);

        var companyMonths = await _context.Companies.AsNoTracking()
            .Where(c => c.CreatedAtUtc >= windowStart && c.CreatedAtUtc < windowEnd)
            .GroupBy(c => new { c.CreatedAtUtc.Year, c.CreatedAtUtc.Month })
            .Select(g => new { g.Key.Year, g.Key.Month, Count = g.Count() })
            .ToListAsync(cancellationToken);
        var rfqMonths = await _context.Rfqs.AsNoTracking()
            .Where(r => !r.IsDeleted && r.CreatedAtUtc >= windowStart && r.CreatedAtUtc < windowEnd)
            .GroupBy(r => new { r.CreatedAtUtc.Year, r.CreatedAtUtc.Month })
            .Select(g => new { g.Key.Year, g.Key.Month, Count = g.Count() })
            .ToListAsync(cancellationToken);
        var dealMonths = await _context.Deals.AsNoTracking()
            .Where(d => d.CreatedAtUtc >= windowStart && d.CreatedAtUtc < windowEnd)
            .GroupBy(d => new { d.CreatedAtUtc.Year, d.CreatedAtUtc.Month, d.Status, Both = d.ConfirmedByBuyerAtUtc != null && d.ConfirmedBySupplierAtUtc != null })
            .Select(g => new { g.Key.Year, g.Key.Month, g.Key.Status, g.Key.Both, Count = g.Count(), Volume = g.Sum(d => d.AgreedPrice) })
            .ToListAsync(cancellationToken);

        var activity = new List<ActivityTimelineDto>();
        for (var start = windowStart; start < windowEnd; start = start.AddMonths(1))
        {
            var (y, m) = (start.Year, start.Month);
            var monthDeals = dealMonths.Where(x => x.Year == y && x.Month == m).ToList();
            activity.Add(new ActivityTimelineDto(
                start.ToString("yyyy-MM", System.Globalization.CultureInfo.InvariantCulture),
                companyMonths.Where(x => x.Year == y && x.Month == m).Sum(x => x.Count),
                rfqMonths.Where(x => x.Year == y && x.Month == m).Sum(x => x.Count),
                monthDeals.Sum(x => x.Count),
                monthDeals.Where(x => CountsAsTradedVolume(x.Status, x.Both)).Sum(x => x.Volume),
                start));
        }

        return new AdminAnalyticsResponse(kpis, sectors, activity, now);
    }

        public async Task<byte[]> ExportCompaniesCsvAsync(CancellationToken cancellationToken = default)
    {
        var companies = await _context.Companies
            .AsNoTracking()
            .Include(c => c.ContactDetails)
            .OrderByDescending(c => c.CreatedAtUtc)
            .ToListAsync(cancellationToken);

        var sb = new StringBuilder();
        sb.Append('\uFEFF');
        sb.AppendLine("ID,LegalName,TradeName,IndustrySector,City,Governorate,TaxId,CommercialReg,Status,CanTrade,CreatedAt");

        foreach (var c in companies)
        {
            sb.Append('"').Append(c.Id).Append('"').Append(',')
              .Append('"').Append(EscapeCsv(c.LegalName)).Append('"').Append(',')
              .Append('"').Append(EscapeCsv(c.TradeName)).Append('"').Append(',')
              .Append('"').Append(EscapeCsv(c.IndustrySector)).Append('"').Append(',')
              .Append('"').Append(EscapeCsv(c.City)).Append('"').Append(',')
              .Append('"').Append(EscapeCsv(c.Governorate)).Append('"').Append(',')
              .Append('"').Append(EscapeCsv(c.ContactDetails?.TaxIdNumber ?? "")).Append('"').Append(',')
              .Append('"').Append(EscapeCsv(c.ContactDetails?.CommercialRegistrationNumber ?? "")).Append('"').Append(',')
              .Append('"').Append(c.VerificationStatus).Append('"').Append(',')
              .Append('"').Append(c.CanPerformCommercialActivities).Append('"').Append(',')
              .Append('"').Append(c.CreatedAtUtc.ToString("yyyy-MM-dd HH:mm")).Append('"').AppendLine();
        }

        return Encoding.UTF8.GetBytes(sb.ToString());
    }

    private static string EscapeCsv(string? value)
    {
        if (string.IsNullOrEmpty(value)) return string.Empty;
        return value.Replace(new string('"', 1), new string('"', 2));
    }
}
