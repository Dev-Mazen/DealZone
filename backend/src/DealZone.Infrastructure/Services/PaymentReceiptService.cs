using System.Globalization;
using System.Text.RegularExpressions;
using DealZone.Application.Common.Exceptions;
using DealZone.Application.Common.Interfaces;
using DealZone.Application.Common.Localization;
using DealZone.Application.Deals.DTOs;
using DealZone.Domain.Companies;
using DealZone.Domain.Deals;
using DealZone.Domain.Exceptions;
using DealZone.Domain.Notifications;
using DealZone.Domain.Purchasing;
using DealZone.Infrastructure.Options;
using DealZone.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;

namespace DealZone.Infrastructure.Services;

/// <summary>
/// Deposit and balance receipts. The platform only records what the parties say happened:
/// no payment gateway, no collection, no refunds, no card or account numbers.
/// </summary>
public class PaymentReceiptService : IPaymentReceiptService
{
    private const string StorageFolder = "payment-receipts";
    private const int ReasonMinLength = 5;
    private const int ReasonMaxLength = 500;
    private const int ReferenceMaxLength = 64;

    // Real file type from the first bytes; the client's extension and content type are not trusted.
    private static readonly (byte[] Signature, string Extension, string ContentType)[] FileSignatures =
    [
        ([0x25, 0x50, 0x44, 0x46], ".pdf", "application/pdf"),
        ([0xFF, 0xD8, 0xFF], ".jpg", "image/jpeg"),
        ([0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A], ".png", "image/png"),
    ];

    private static readonly HashSet<string> AllowedExtensions =
        new(StringComparer.OrdinalIgnoreCase) { ".pdf", ".jpg", ".jpeg", ".png" };

    private static readonly Regex ReferencePattern = new(@"^[\p{L}\p{N}\-_/#. ]+$", RegexOptions.Compiled);

    private readonly DealZoneDbContext _context;
    private readonly ICurrentUser _currentUser;
    private readonly IFileStorageService _fileStorage;
    private readonly INotificationService _notificationService;
    private readonly IDateTimeProvider _dateTimeProvider;
    private readonly PaymentSettings _settings;
    private readonly ILogger<PaymentReceiptService> _logger;

    public PaymentReceiptService(
        DealZoneDbContext context,
        ICurrentUser currentUser,
        IFileStorageService fileStorage,
        INotificationService notificationService,
        IDateTimeProvider dateTimeProvider,
        IOptions<PaymentSettings> settings,
        ILogger<PaymentReceiptService> logger)
    {
        _context = context;
        _currentUser = currentUser;
        _fileStorage = fileStorage;
        _notificationService = notificationService;
        _dateTimeProvider = dateTimeProvider;
        _settings = settings.Value;
        _logger = logger;
    }

    // ---------------------------------------------------------------------
    // Amounts (from the PO total and the configured deposit percent)
    // ---------------------------------------------------------------------

    public static decimal ComputeDeposit(decimal total, decimal depositPercent) =>
        Math.Round(total * depositPercent / 100m, 2, MidpointRounding.AwayFromZero);

    public static decimal ComputeBalance(decimal total, decimal depositPercent) =>
        total - ComputeDeposit(total, depositPercent);

    /// <summary>Which receipt the order is waiting for now, or null.</summary>
    public static ReceiptKind? NextReceiptKind(Deal deal) => deal.Status switch
    {
        OrderStatus.Confirmed when deal.IsPurchaseOrderConfirmed => ReceiptKind.Deposit,
        OrderStatus.Delivered => ReceiptKind.Balance,
        _ => null
    };

    // ---------------------------------------------------------------------
    // Read
    // ---------------------------------------------------------------------

    public async Task<OrderPaymentsResponse> GetPaymentsAsync(Guid dealId, CancellationToken cancellationToken = default)
    {
        var (deal, caller) = await LoadForCallerAsync(dealId, tracking: false, cancellationToken);
        return Map(deal, caller);
    }

    public async Task<ReceiptFileResult> GetReceiptFileAsync(Guid dealId, Guid receiptId, CancellationToken cancellationToken = default)
    {
        var (deal, _) = await LoadForCallerAsync(dealId, tracking: false, cancellationToken);
        var receipt = deal.Receipts.FirstOrDefault(r => r.Id == receiptId)
            ?? throw new NotFoundException($"Receipt '{receiptId}' was not found.");

        Stream stream;
        try
        {
            stream = await _fileStorage.RetrieveAsync(receipt.StorageKey, cancellationToken);
        }
        catch (FileNotFoundException)
        {
            throw new NotFoundException("The receipt file is missing from storage.");
        }

        return new ReceiptFileResult(stream, receipt.ContentType, receipt.FileName);
    }

    // ---------------------------------------------------------------------
    // Buyer: upload
    // ---------------------------------------------------------------------

    public async Task<OrderPaymentsResponse> UploadReceiptAsync(
        Guid dealId,
        UploadPaymentReceiptRequest request,
        Stream content,
        string fileName,
        long length,
        CancellationToken cancellationToken = default)
    {
        var (deal, caller) = await LoadForCallerAsync(dealId, tracking: true, cancellationToken);

        if (!caller.IsBuyer || caller.Member is null ||
            caller.Member.Role is not (CompanyRole.Owner or CompanyRole.Admin or CompanyRole.ProcurementManager))
        {
            throw new ForbiddenException("Only buyer Owners, Admins, or Procurement Managers can upload payment receipts.");
        }

        if (!Enum.TryParse<ReceiptKind>(request.Kind, true, out var kind) || !Enum.IsDefined(kind))
            throw new ValidationException(nameof(request.Kind), $"Unknown receipt kind '{request.Kind}'.", ErrorCodes.ReceiptNotAllowedNow);

        if (NextReceiptKind(deal) != kind)
        {
            throw new ConflictException($"A {kind} receipt can't be uploaded while the order is '{deal.Status}'.")
                .WithCode(ErrorCodes.ReceiptNotAllowedNow);
        }

        if (deal.Receipts.Any(r => r.Kind == kind && r.Status == ReceiptStatus.Pending))
        {
            throw new ConflictException("A receipt is already waiting for the supplier's answer.")
                .WithCode(ErrorCodes.ReceiptPendingExists);
        }

        if (request.Amount <= 0 || request.Amount > deal.AgreedPrice || decimal.Round(request.Amount, 2) != request.Amount)
            throw new ValidationException(nameof(request.Amount), "The amount must be positive, at most the order total, with up to 2 decimals.", ErrorCodes.ReceiptAmountInvalid);

        if (!Enum.TryParse<PaymentMethod>(request.Method, true, out var method) || !Enum.IsDefined(method) || int.TryParse(request.Method, out _))
            throw new ValidationException(nameof(request.Method), $"Unknown payment method '{request.Method}'.", ErrorCodes.ReceiptMethodInvalid);

        var reference = string.IsNullOrWhiteSpace(request.TransactionReference) ? null : request.TransactionReference.Trim();
        if (reference is not null && (reference.Length > ReferenceMaxLength || !ReferencePattern.IsMatch(reference)))
            throw new ValidationException(nameof(request.TransactionReference), "The transaction reference has invalid characters or is too long.", ErrorCodes.ReceiptReferenceInvalid);

        var (extension, contentType) = ValidateFile(content, fileName, length, _settings.MaxReceiptSizeBytes);

        var now = _dateTimeProvider.UtcNow;
        var userId = _currentUser.Id!.Value;
        var depositPercent = _settings.DepositPercentFor(deal.DepositPercent);
        var expected = kind == ReceiptKind.Deposit
            ? ComputeDeposit(deal.AgreedPrice, depositPercent)
            : ComputeBalance(deal.AgreedPrice, depositPercent);

        var storageKey = await _fileStorage.StoreAsync(deal.BuyerCompanyId, StorageFolder, extension, content, cancellationToken);

        var receipt = new PaymentReceipt
        {
            Id = Guid.NewGuid(),
            DealId = deal.Id,
            Kind = kind,
            Status = ReceiptStatus.Pending,
            Amount = request.Amount,
            ExpectedAmount = expected,
            Currency = deal.Currency,
            Method = method,
            TransactionReference = reference,
            StorageKey = storageKey,
            FileName = SafeFileName(fileName, extension),
            ContentType = contentType,
            SizeBytes = length,
            UploadedByUserId = userId,
            UploadedAtUtc = now,
        };
        deal.Receipts.Add(receipt);
        deal.RecordEvent(kind == ReceiptKind.Deposit ? "receipt.depositUploaded" : "receipt.balanceUploaded", OrderActor.Buyer, userId, now);

        try
        {
            await _context.SaveChangesAsync(cancellationToken);
        }
        catch
        {
            // Don't leave an orphan file when the row could not be saved.
            await _fileStorage.DeleteAsync(storageKey, CancellationToken.None);
            throw;
        }

        _logger.LogInformation("{Kind} receipt {ReceiptId} uploaded for deal {DealNumber}.", kind, receipt.Id, deal.DealNumber);

        await _notificationService.CreateLocalizedNotificationsForCompanyMembersAsync(
            deal.SupplierCompanyId, null, NotificationType.PaymentReceiptUploaded,
            new LocalizedText("notif.receiptUploaded", new Dictionary<string, string>
            {
                ["number"] = await OrderReference.NumberAsync(_context, deal, cancellationToken),
                ["kind"] = $"@receipt.kind.{kind}",
                ["amount"] = request.Amount.ToString("N2", CultureInfo.InvariantCulture),
                ["currency"] = deal.Currency,
            }),
            "Deal", deal.Id, $"receipt_uploaded_{receipt.Id}", cancellationToken);

        return Map(deal, caller);
    }

    // ---------------------------------------------------------------------
    // Supplier: confirm / not received
    // ---------------------------------------------------------------------

    public async Task<OrderPaymentsResponse> ConfirmReceiptAsync(Guid dealId, Guid receiptId, CancellationToken cancellationToken = default)
    {
        var (deal, caller) = await LoadForCallerAsync(dealId, tracking: true, cancellationToken);
        var receipt = RequireReviewableReceipt(deal, caller, receiptId);

        var now = _dateTimeProvider.UtcNow;
        var userId = _currentUser.Id!.Value;

        receipt.Status = ReceiptStatus.Confirmed;
        receipt.ReviewedAtUtc = now;
        receipt.ReviewedByUserId = userId;

        if (receipt.Kind == ReceiptKind.Deposit)
        {
            deal.TransitionTo(OrderStatus.DepositPaid, OrderActor.Supplier, userId, now, "deposit.confirmed");
        }
        else
        {
            deal.TransitionTo(OrderStatus.Completed, OrderActor.Supplier, userId, now, "balance.confirmed");
            deal.CompletedAtUtc = now;
            deal.CompletedByUserId = userId;
            if (deal.DirectPurchase != null)
                deal.DirectPurchase.Status = DirectPurchaseStatus.Completed;
        }

        await _context.SaveChangesAsync(cancellationToken);
        _logger.LogInformation("{Kind} receipt {ReceiptId} confirmed for deal {DealNumber}; status {Status}.", receipt.Kind, receipt.Id, deal.DealNumber, deal.Status);

        var template = new LocalizedText("notif.orderStatusChanged", new Dictionary<string, string>
        {
            ["number"] = await OrderReference.NumberAsync(_context, deal, cancellationToken),
            ["status"] = $"@orderStatus.{deal.Status}",
        });
        var stamp = $"{deal.Id}_{deal.Status}_{now.Ticks}";
        await _notificationService.CreateLocalizedNotificationsForCompanyMembersAsync(
            deal.BuyerCompanyId, null, NotificationType.DealStatusChanged, template, "Deal", deal.Id, $"order_status_{stamp}_buyer", cancellationToken);
        await _notificationService.CreateLocalizedNotificationsForCompanyMembersAsync(
            deal.SupplierCompanyId, null, NotificationType.DealStatusChanged, template, "Deal", deal.Id, $"order_status_{stamp}_supplier", cancellationToken);

        return Map(deal, caller);
    }

    public async Task<OrderPaymentsResponse> MarkNotReceivedAsync(
        Guid dealId,
        Guid receiptId,
        ReceiptNotReceivedRequest request,
        CancellationToken cancellationToken = default)
    {
        var reason = request?.Reason?.Trim() ?? string.Empty;
        if (reason.Length < ReasonMinLength || reason.Length > ReasonMaxLength)
            throw new ValidationException(nameof(ReceiptNotReceivedRequest.Reason), $"A reason of {ReasonMinLength}–{ReasonMaxLength} characters is required.", ErrorCodes.ReceiptReasonRequired);

        var (deal, caller) = await LoadForCallerAsync(dealId, tracking: true, cancellationToken);
        var receipt = RequireReviewableReceipt(deal, caller, receiptId);

        var now = _dateTimeProvider.UtcNow;
        var userId = _currentUser.Id!.Value;
        receipt.Status = ReceiptStatus.NotReceived;
        receipt.ReviewedAtUtc = now;
        receipt.ReviewedByUserId = userId;
        receipt.NotReceivedReason = reason;
        deal.RecordEvent(receipt.Kind == ReceiptKind.Deposit ? "receipt.depositNotReceived" : "receipt.balanceNotReceived", OrderActor.Supplier, userId, now);

        await _context.SaveChangesAsync(cancellationToken);

        await _notificationService.CreateLocalizedNotificationsForCompanyMembersAsync(
            deal.BuyerCompanyId, null, NotificationType.PaymentReceiptNotReceived,
            new LocalizedText("notif.receiptNotReceived", new Dictionary<string, string>
            {
                ["number"] = await OrderReference.NumberAsync(_context, deal, cancellationToken),
                ["kind"] = $"@receipt.kind.{receipt.Kind}",
                ["reason"] = reason,
            }),
            "Deal", deal.Id, $"receipt_not_received_{receipt.Id}", cancellationToken);

        return Map(deal, caller);
    }

    // ---------------------------------------------------------------------
    // Helpers
    // ---------------------------------------------------------------------

    private sealed record Caller(bool IsAdmin, bool IsBuyer, bool IsSupplier, CompanyMember? Member);

    private async Task<(Deal Deal, Caller Caller)> LoadForCallerAsync(Guid dealId, bool tracking, CancellationToken cancellationToken)
    {
        if (!_currentUser.IsAuthenticated || !_currentUser.Id.HasValue)
            throw new UnauthorizedException("User is not authenticated.");

        IQueryable<Deal> query = _context.Deals.Include(d => d.Receipts);
        if (tracking)
            query = query.Include(d => d.StatusHistory).Include(d => d.DirectPurchase);
        else
            query = query.AsNoTracking();

        var deal = await query.FirstOrDefaultAsync(d => d.Id == dealId || d.DirectPurchaseId == dealId, cancellationToken)
            ?? throw new NotFoundException($"Deal with ID '{dealId}' was not found.");

        if (_currentUser.IsSystemAdmin)
            return (deal, new Caller(true, false, false, null));

        var userId = _currentUser.Id.Value;
        var member = await _context.CompanyMembers
            .Include(m => m.Company)
            .FirstOrDefaultAsync(m => m.UserId == userId && m.IsActive, cancellationToken)
            ?? throw new UnauthorizedException("No active company membership found for the current user.");

        if (member.Company is null || !member.Company.CanPerformCommercialActivities)
            throw new ForbiddenException("Only verified and approved companies are authorized to perform commercial marketplace activities.");

        var isBuyer = deal.BuyerCompanyId == member.CompanyId;
        var isSupplier = deal.SupplierCompanyId == member.CompanyId;
        if (!isBuyer && !isSupplier)
            throw new NotFoundException($"Deal with ID '{dealId}' was not found."); // don't reveal other companies' orders

        return (deal, new Caller(false, isBuyer, isSupplier, member));
    }

    private static bool CanReview(Caller caller) =>
        caller.IsSupplier && caller.Member is not null &&
        caller.Member.Role is CompanyRole.Owner or CompanyRole.Admin or CompanyRole.SalesManager;

    private static PaymentReceipt RequireReviewableReceipt(Deal deal, Caller caller, Guid receiptId)
    {
        if (!CanReview(caller))
            throw new ForbiddenException("Only supplier Owners, Admins, or Sales Managers can answer a payment receipt.");

        var receipt = deal.Receipts.FirstOrDefault(r => r.Id == receiptId)
            ?? throw new NotFoundException($"Receipt '{receiptId}' was not found.");

        if (receipt.Status != ReceiptStatus.Pending)
            throw new ConflictException("This receipt was already answered.").WithCode(ErrorCodes.ReceiptAlreadyReviewed);

        if (NextReceiptKind(deal) != receipt.Kind)
            throw new ConflictException($"A {receipt.Kind} receipt can't be answered while the order is '{deal.Status}'.")
                .WithCode(ErrorCodes.ReceiptNotAllowedNow);

        return receipt;
    }

    /// <summary>Size, extension and real content type (magic bytes). Returns the extension and MIME to store.</summary>
    public static (string Extension, string ContentType) ValidateFile(Stream stream, string fileName, long length, long maxBytes)
    {
        if (length <= 0)
            throw new ValidationException("File", "A receipt file is required.", ErrorCodes.ReceiptFileRequired);

        if (length > maxBytes)
            throw new ValidationException("File", $"The file must not exceed {maxBytes / 1024 / 1024} MB.", ErrorCodes.ReceiptFileTooLarge);

        var claimedExtension = Path.GetExtension(fileName ?? string.Empty);
        if (!AllowedExtensions.Contains(claimedExtension))
            throw new ValidationException("File", "Only images (JPG, PNG) or PDF are allowed.", ErrorCodes.ReceiptFileType);

        if (!stream.CanSeek)
            throw new ValidationException("File", "The file stream must be seekable.", ErrorCodes.ReceiptFileType);

        stream.Position = 0;
        var buffer = new byte[8];
        var read = stream.Read(buffer, 0, buffer.Length);
        stream.Position = 0;

        foreach (var (signature, extension, contentType) in FileSignatures)
        {
            if (read >= signature.Length && buffer.AsSpan(0, signature.Length).SequenceEqual(signature))
            {
                var claimedIsPdf = claimedExtension.Equals(".pdf", StringComparison.OrdinalIgnoreCase);
                if (claimedIsPdf != (extension == ".pdf"))
                    break; // e.g. an image renamed to .pdf, or a PDF renamed to .jpg
                return (extension, contentType);
            }
        }

        throw new ValidationException("File", "The file content is not a JPG, PNG or PDF.", ErrorCodes.ReceiptFileType);
    }

    private static string SafeFileName(string fileName, string extension)
    {
        var name = Path.GetFileNameWithoutExtension(Path.GetFileName(fileName ?? string.Empty));
        name = new string(name.Where(c => !char.IsControl(c) && !Path.GetInvalidFileNameChars().Contains(c)).ToArray()).Trim();
        if (string.IsNullOrEmpty(name)) name = "receipt";
        if (name.Length > 200) name = name[..200];
        return name + extension;
    }

    private OrderPaymentsResponse Map(Deal deal, Caller caller)
    {
        var depositPercent = _settings.DepositPercentFor(deal.DepositPercent);
        var next = NextReceiptKind(deal);
        var pendingOfNext = next.HasValue && deal.Receipts.Any(r => r.Kind == next && r.Status == ReceiptStatus.Pending);

        var canUpload = next.HasValue && !pendingOfNext && caller.IsBuyer && caller.Member is not null &&
            caller.Member.Role is CompanyRole.Owner or CompanyRole.Admin or CompanyRole.ProcurementManager;
        var canReview = pendingOfNext && CanReview(caller);

        return new OrderPaymentsResponse(
            deal.Id,
            deal.DealNumber,
            deal.Status.ToString(),
            deal.AgreedPrice,
            deal.Currency,
            depositPercent,
            ComputeDeposit(deal.AgreedPrice, depositPercent),
            ComputeBalance(deal.AgreedPrice, depositPercent),
            _settings.InstaPayPerTransactionLimit,
            _settings.InstaPayDailyLimit,
            _settings.MaxReceiptSizeBytes,
            next?.ToString(),
            canUpload,
            canReview,
            deal.Receipts
                .OrderBy(r => r.UploadedAtUtc)
                .Select(r => new PaymentReceiptResponse(
                    r.Id, r.Kind.ToString(), r.Status.ToString(), r.Amount, r.ExpectedAmount, r.Currency,
                    r.Method.ToString(), r.TransactionReference, r.FileName, r.ContentType, r.SizeBytes,
                    r.UploadedAtUtc, r.ReviewedAtUtc, r.NotReceivedReason))
                .ToList());
    }
}
