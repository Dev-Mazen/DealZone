using DealZone.Application.Common.Exceptions;
using DealZone.Application.Common.Interfaces;
using DealZone.Application.Common.Localization;
using DealZone.Application.Deals.DTOs;
using DealZone.Domain.Companies;
using DealZone.Domain.Deals;
using DealZone.Domain.Exceptions;
using DealZone.Domain.Notifications;
using DealZone.Infrastructure.Options;
using DealZone.Infrastructure.Persistence;
using FluentValidation;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;

namespace DealZone.Infrastructure.Services;

/// <summary>Reply and evidence on a dispute. Files follow the payment-receipt rules and live outside wwwroot.</summary>
public class DisputeEvidenceService : IDisputeEvidenceService
{
    private const string StorageFolder = "dispute-evidence";
    private const int NoteMaxLength = 1000;

    private readonly DealZoneDbContext _context;
    private readonly ICurrentUser _currentUser;
    private readonly IFileStorageService _fileStorage;
    private readonly INotificationService _notificationService;
    private readonly IDateTimeProvider _clock;
    private readonly IUploadValidator _uploads;
    private readonly DisputeSettings _settings;
    private readonly IValidator<DisputeResponseRequest> _responseValidator;
    private readonly ILogger<DisputeEvidenceService> _logger;

    public DisputeEvidenceService(
        DealZoneDbContext context,
        ICurrentUser currentUser,
        IFileStorageService fileStorage,
        INotificationService notificationService,
        IDateTimeProvider clock,
        IUploadValidator uploads,
        IOptions<DisputeSettings> settings,
        IValidator<DisputeResponseRequest> responseValidator,
        ILogger<DisputeEvidenceService> logger)
    {
        _context = context;
        _currentUser = currentUser;
        _fileStorage = fileStorage;
        _notificationService = notificationService;
        _clock = clock;
        _uploads = uploads;
        _settings = settings.Value;
        _responseValidator = responseValidator;
        _logger = logger;
    }

    private sealed record Caller(bool IsAdmin, Guid? CompanyId, bool IsBuyer, CompanyMember? Member);

    public async Task<DisputeDetailResponse> GetAsync(Guid dealId, Guid disputeId, CancellationToken cancellationToken = default)
    {
        var (dispute, caller) = await LoadAsync(dealId, disputeId, tracking: false, cancellationToken);
        return Map(dispute, caller);
    }

    public async Task<DisputeDetailResponse> RespondAsync(Guid dealId, Guid disputeId, DisputeResponseRequest request, CancellationToken cancellationToken = default)
    {
        var validation = await _responseValidator.ValidateAsync(request, cancellationToken);
        if (!validation.IsValid) throw new DealZone.Application.Common.Exceptions.ValidationException(validation.Errors);

        var (dispute, caller) = await LoadAsync(dealId, disputeId, tracking: true, cancellationToken);
        RequireParty(caller);
        RequireOpen(dispute);

        if (caller.CompanyId == dispute.OpenedByCompanyId)
            throw new ConflictException("The company that opened the dispute cannot reply to it; add evidence instead.")
                .WithCode(ErrorCodes.DisputeOwnDispute);
        if (dispute.RespondedAtUtc.HasValue)
            throw new ConflictException("This dispute already has a reply; add evidence instead.")
                .WithCode(ErrorCodes.DisputeAlreadyResponded);

        var now = _clock.UtcNow;
        dispute.RespondedByCompanyId = caller.CompanyId;
        dispute.RespondedByUserId = _currentUser.Id;
        dispute.ResponseNote = request.Note.Trim();
        dispute.RespondedAtUtc = now;
        dispute.Status = DisputeStatus.UnderReview;
        dispute.Deal.RecordEvent("dispute.responded", caller.IsBuyer ? OrderActor.Buyer : OrderActor.Supplier, _currentUser.Id, now);
        await _context.SaveChangesAsync(cancellationToken);

        await NotifyAsync(dispute, dispute.OpenedByCompanyId, "notif.disputeResponded", $"dispute_responded_{dispute.Id}", cancellationToken);
        return Map(dispute, caller);
    }

    public async Task<DisputeDetailResponse> AddEvidenceAsync(
        Guid dealId, Guid disputeId, string? note, Stream content, string fileName, long length, CancellationToken cancellationToken = default)
    {
        var (dispute, caller) = await LoadAsync(dealId, disputeId, tracking: true, cancellationToken);
        RequireParty(caller);
        RequireOpen(dispute);

        var cleanNote = string.IsNullOrWhiteSpace(note) ? null : note.Trim();
        if (cleanNote is { Length: > NoteMaxLength })
            throw new DealZone.Application.Common.Exceptions.ValidationException(nameof(note), $"The note must not exceed {NoteMaxLength} characters.", ErrorCodes.DisputeEvidenceNoteInvalid);

        if (dispute.Evidence.Count(e => e.UploadedByCompanyId == caller.CompanyId) >= _settings.EffectiveMaxEvidencePerCompany)
            throw new ConflictException("The evidence limit for this dispute was reached.").WithCode(ErrorCodes.DisputeEvidenceLimit);

        // Same checks as receipts: real file type from the first bytes, size limit, safe name.
        var (extension, contentType) = _uploads.ValidateDocument(UploadKind.Receipt, content, fileName, length);

        var now = _clock.UtcNow;
        var storageKey = await _fileStorage.StoreAsync(caller.CompanyId!.Value, StorageFolder, extension, content, cancellationToken);
        var evidence = new DisputeEvidence
        {
            Id = Guid.NewGuid(),
            DisputeId = dispute.Id,
            UploadedByCompanyId = caller.CompanyId!.Value,
            UploadedByUserId = _currentUser.Id!.Value,
            Note = cleanNote,
            StorageKey = storageKey,
            FileName = SafeFileName(fileName, extension),
            ContentType = contentType,
            SizeBytes = length,
            UploadedAtUtc = now,
        };
        evidence.Dispute = dispute;
        _context.DisputeEvidence.Add(evidence);
        dispute.Deal.RecordEvent("dispute.evidenceAdded", caller.IsBuyer ? OrderActor.Buyer : OrderActor.Supplier, _currentUser.Id, now);

        try
        {
            await _context.SaveChangesAsync(cancellationToken);
        }
        catch
        {
            await _fileStorage.DeleteAsync(storageKey, CancellationToken.None);
            throw;
        }

        var otherCompanyId = caller.IsBuyer ? dispute.Deal.SupplierCompanyId : dispute.Deal.BuyerCompanyId;
        await NotifyAsync(dispute, otherCompanyId, "notif.disputeEvidence", $"dispute_evidence_{evidence.Id}", cancellationToken);
        return Map(dispute, caller);
    }

    public async Task<DisputeEvidenceFileResult> GetFileAsync(Guid dealId, Guid disputeId, Guid evidenceId, CancellationToken cancellationToken = default)
    {
        var (dispute, _) = await LoadAsync(dealId, disputeId, tracking: false, cancellationToken);
        var evidence = dispute.Evidence.FirstOrDefault(e => e.Id == evidenceId)
            ?? throw new NotFoundException($"Evidence '{evidenceId}' was not found.");
        try
        {
            var stream = await _fileStorage.RetrieveAsync(evidence.StorageKey, cancellationToken);
            return new DisputeEvidenceFileResult(stream, evidence.ContentType, evidence.FileName);
        }
        catch (FileNotFoundException)
        {
            throw new NotFoundException("The evidence file is missing from storage.");
        }
    }

    // ---------------------------------------------------------------------

    private async Task<(DealDispute Dispute, Caller Caller)> LoadAsync(Guid dealId, Guid disputeId, bool tracking, CancellationToken cancellationToken)
    {
        if (!_currentUser.IsAuthenticated || !_currentUser.Id.HasValue)
            throw new UnauthorizedException("User is not authenticated.");

        IQueryable<DealDispute> query = _context.DealDisputes
            .Include(d => d.Deal).ThenInclude(d => d.StatusHistory)
            .Include(d => d.OpenedByCompany)
            .Include(d => d.Evidence).ThenInclude(e => e.UploadedByCompany);
        if (!tracking) query = query.AsNoTracking();

        var dispute = await query.FirstOrDefaultAsync(d => d.Id == disputeId && d.DealId == dealId, cancellationToken)
            ?? throw new NotFoundException($"Dispute '{disputeId}' was not found.");

        if (_currentUser.IsSystemAdmin)
            return (dispute, new Caller(true, null, false, null));

        var userId = _currentUser.Id.Value;
        var member = await _context.CompanyMembers.Include(m => m.Company)
            .FirstOrDefaultAsync(m => m.UserId == userId && m.IsActive, cancellationToken)
            ?? throw new UnauthorizedException("No active company membership found for the current user.");
        if (member.Company is null || !member.Company.CanPerformCommercialActivities)
            throw new ForbiddenException("Only verified and approved companies are authorized to perform commercial marketplace activities.").WithCode(ErrorCodes.CompanyNotApproved);

        var isBuyer = dispute.Deal.BuyerCompanyId == member.CompanyId;
        if (!isBuyer && dispute.Deal.SupplierCompanyId != member.CompanyId)
            throw new NotFoundException($"Dispute '{disputeId}' was not found."); // never reveal other companies' disputes

        return (dispute, new Caller(false, member.CompanyId, isBuyer, member));
    }

    /// <summary>Same roles as opening a dispute: Owner/Admin plus Procurement (buyer) or Sales (supplier).</summary>
    private static bool MayAct(Caller caller) =>
        caller.Member is not null &&
        (caller.Member.Role is CompanyRole.Owner or CompanyRole.Admin ||
         caller.Member.Role == (caller.IsBuyer ? CompanyRole.ProcurementManager : CompanyRole.SalesManager));

    private static void RequireParty(Caller caller)
    {
        if (caller.IsAdmin || !MayAct(caller))
            throw new ForbiddenException("Only the Owners, Admins and Procurement/Sales Managers of the two companies can reply or add evidence.");
    }

    private static void RequireOpen(DealDispute dispute)
    {
        if (dispute.Status is DisputeStatus.Resolved or DisputeStatus.Dismissed)
            throw new ConflictException("This dispute is closed.").WithCode(ErrorCodes.DisputeClosed);
    }

    private async Task NotifyAsync(DealDispute dispute, Guid companyId, string key, string eventKey, CancellationToken ct) =>
        await _notificationService.CreateLocalizedNotificationsForCompanyMembersAsync(
            companyId, null, NotificationType.DealDisputeOpened,
            new LocalizedText(key, new Dictionary<string, string> { ["number"] = await OrderReference.NumberAsync(_context, dispute.Deal, ct) }),
            "Deal", dispute.DealId, eventKey, ct);

    private static string SafeFileName(string fileName, string extension)
    {
        var name = Path.GetFileNameWithoutExtension(Path.GetFileName(fileName ?? string.Empty));
        name = new string(name.Where(c => !char.IsControl(c) && !Path.GetInvalidFileNameChars().Contains(c)).ToArray()).Trim();
        if (string.IsNullOrEmpty(name)) name = "evidence";
        if (name.Length > 200) name = name[..200];
        return name + extension;
    }

    private DisputeDetailResponse Map(DealDispute d, Caller caller)
    {
        string NameOf(Company? c) => c is null ? "Verified Company" : !string.IsNullOrWhiteSpace(c.TradeName) ? c.TradeName : c.LegalName;
        var open = d.Status is not (DisputeStatus.Resolved or DisputeStatus.Dismissed);
        var canAct = !caller.IsAdmin && MayAct(caller) && open;
        var canRespond = canAct && caller.CompanyId != d.OpenedByCompanyId && !d.RespondedAtUtc.HasValue;
        var canEvidence = canAct && d.Evidence.Count(e => e.UploadedByCompanyId == caller.CompanyId) < _settings.EffectiveMaxEvidencePerCompany;

        return new DisputeDetailResponse(
            d.Id, d.DealId, d.Deal.DealNumber, d.OpenedByCompanyId, NameOf(d.OpenedByCompany),
            d.Category.ToString(), d.Reason, d.Description, d.Status.ToString(),
            d.ResolutionAction?.ToString(), d.ResolutionNotes, d.ResolvedByUserId, d.OpenedAtUtc, d.ResolvedAtUtc,
            null,
            d.ResolutionTargetStatus?.ToString(), d.ResolutionFavor?.ToString(),
            d.RespondedByCompanyId, d.ResponseNote, d.RespondedAtUtc,
            d.Evidence.OrderBy(e => e.UploadedAtUtc)
                .Select(e => new DisputeEvidenceResponse(
                    e.Id, e.UploadedByCompanyId, NameOf(e.UploadedByCompany), e.UploadedByCompanyId == caller.CompanyId,
                    e.Note, e.FileName, e.ContentType, e.SizeBytes, e.UploadedAtUtc))
                .ToList(),
            canRespond, canEvidence);
    }
}
