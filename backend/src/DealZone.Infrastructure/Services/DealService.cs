using DealZone.Application.Common.Validation;
using DealZone.Application.Common.Privacy;
using DealZone.Application.Common.Localization;
using System.Text.Json;
using DealZone.Application.Common.Exceptions;
using DealZone.Application.Common.Interfaces;
using DealZone.Application.Common.Models;
using DealZone.Application.Deals.DTOs;
using DealZone.Domain.Companies;
using DealZone.Domain.Deals;
using DealZone.Domain.Exceptions;
using DealZone.Domain.Notifications;
using DealZone.Domain.Purchasing;
using DealZone.Infrastructure.Persistence;
using FluentValidation;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;
using DealZone.Infrastructure.Options;

namespace DealZone.Infrastructure.Services;

public class DealService : IDealService
{
    private readonly DealZoneDbContext _context;
    private readonly ICurrentUser _currentUser;
    private readonly INotificationService _notificationService;
    private readonly IEmailService _emailService;
    private readonly IDateTimeProvider _dateTimeProvider;
    private readonly ILogger<DealService> _logger;
    private readonly IValidator<CancelDealRequest> _cancelDealValidator;
    private readonly IValidator<CreateDisputeRequest> _createDisputeValidator;
    private readonly IValidator<ResolveDisputeRequest> _resolveDisputeValidator;

    private readonly PaymentSettings _paymentSettings;
    private readonly IPurchaseOrderService? _purchaseOrders;
    private readonly DealZone.Application.Admin.DTOs.ICommissionRecorder? _commissionRecorder;

    /// <summary>Adds the commission record when the deal is Delivered (idempotent); saved with the status change.</summary>
    private async Task RecordCommissionIfDeliveredAsync(Deal deal, CancellationToken cancellationToken)
    {
        if (deal.Status == OrderStatus.Delivered && _commissionRecorder is not null)
            await _commissionRecorder.EnsureRecordAsync(deal, cancellationToken);
    }

    public DealService(
        DealZoneDbContext context,
        ICurrentUser currentUser,
        INotificationService notificationService,
        IEmailService emailService,
        IDateTimeProvider dateTimeProvider,
        ILogger<DealService> logger,
        IValidator<CancelDealRequest> cancelDealValidator,
        IValidator<CreateDisputeRequest> createDisputeValidator,
        IValidator<ResolveDisputeRequest> resolveDisputeValidator,
        IOptions<PaymentSettings>? paymentSettings = null,
        IPurchaseOrderService? purchaseOrders = null,
        DealZone.Application.Admin.DTOs.ICommissionRecorder? commissionRecorder = null)
    {
        _commissionRecorder = commissionRecorder;
        _purchaseOrders = purchaseOrders;
        _paymentSettings = paymentSettings?.Value ?? new PaymentSettings();
        _context = context;
        _currentUser = currentUser;
        _notificationService = notificationService;
        _emailService = emailService;
        _dateTimeProvider = dateTimeProvider;
        _logger = logger;
        _cancelDealValidator = cancelDealValidator;
        _createDisputeValidator = createDisputeValidator;
        _resolveDisputeValidator = resolveDisputeValidator;
    }

    // -------------------------------------------------------------------------
    // 1. Get My Deals (Paginated)
    // -------------------------------------------------------------------------

    public async Task<PagedResult<DealSummaryResponse>> GetMyDealsAsync(
        string? status,
        int pageNumber,
        int pageSize,
        CancellationToken cancellationToken = default)
    {
        var (company, _) = await RequireApprovedCompanyAsync(cancellationToken);

        pageNumber = Math.Max(1, pageNumber);
        pageSize = Math.Clamp(pageSize, 1, 100);

        var query = _context.Deals
            .AsNoTracking()
            .Include(d => d.Rfq)
                .ThenInclude(r => r!.TargetCategory)
            .Include(d => d.Offer)
            .Include(d => d.DirectPurchase)
                .ThenInclude(dp => dp!.CatalogProduct)
            .Include(d => d.ProductNegotiation)
                .ThenInclude(pn => pn!.CatalogProduct)
            .Include(d => d.BuyerCompany)
            .Include(d => d.SupplierCompany)
            .Where(d => d.BuyerCompanyId == company.Id || d.SupplierCompanyId == company.Id);

        if (!string.IsNullOrWhiteSpace(status))
        {
            if (!Enum.TryParse<OrderStatus>(status, true, out var dealStatus))
            {
                throw new DealZone.Application.Common.Exceptions.ValidationException(nameof(status), $"Invalid deal status '{status}'.");
            }
            query = query.Where(d => d.Status == dealStatus);
        }

        var totalCount = await query.CountAsync(cancellationToken);

        var deals = await query
            .OrderByDescending(d => d.CreatedAtUtc)
            .Skip((pageNumber - 1) * pageSize)
            .Take(pageSize)
            .ToListAsync(cancellationToken);

        var poNumbers = await OrderReference.NumbersAsync(_context, deals.Select(d => d.Id), cancellationToken);
        var items = deals.Select(d => MapToSummaryResponse(d, company.Id) with { ReferenceNumber = poNumbers.GetValueOrDefault(d.Id) ?? d.DealNumber }).ToList();

        return PagedResult<DealSummaryResponse>.Create(items, pageNumber, pageSize, totalCount);
    }

    // -------------------------------------------------------------------------
    // 2. Get Deal By ID
    // -------------------------------------------------------------------------

    public async Task<DealDetailResponse> GetDealByIdAsync(
        Guid dealId,
        CancellationToken cancellationToken = default)
    {
        var deal = await _context.Deals
            .AsNoTracking()
            .Include(d => d.Rfq)
            .Include(d => d.Offer)
            .Include(d => d.DirectPurchase)
                .ThenInclude(dp => dp!.CatalogProduct)
            .Include(d => d.ProductNegotiation)
                .ThenInclude(pn => pn!.CatalogProduct)
            .Include(d => d.BuyerCompany)
            .Include(d => d.SupplierCompany)
            .Include(d => d.Disputes)
                .ThenInclude(dp => dp.OpenedByCompany)
            .Include(d => d.StatusHistory)
            .FirstOrDefaultAsync(d => d.Id == dealId || d.DirectPurchaseId == dealId, cancellationToken)
            ?? throw new NotFoundException($"Deal with ID '{dealId}' was not found.");

        Guid? callerCompanyId = null;

        if (!_currentUser.IsSystemAdmin)
        {
            var (company, _) = await RequireApprovedCompanyAsync(cancellationToken);
            callerCompanyId = company.Id;

            if (deal.BuyerCompanyId != company.Id && deal.SupplierCompanyId != company.Id)
            {
                throw new NotFoundException($"Deal with ID '{dealId}' was not found.");
            }
        }

        var response = MapToDetailResponse(deal, callerCompanyId) with { ReferenceNumber = await OrderReference.NumberAsync(_context, deal, cancellationToken) };
        return response with { Contacts = await LoadContactsAsync(deal, callerCompanyId, cancellationToken) };
    }

    /// <summary>Both parties' contact data under the single visibility rule (see <see cref="ContactVisibility"/>).</summary>
    private async Task<DealContactsResponse> LoadContactsAsync(Deal deal, Guid? callerCompanyId, CancellationToken cancellationToken)
    {
        var isAdmin = _currentUser.IsSystemAdmin;
        var companies = await _context.Companies.AsNoTracking()
            .Include(c => c.ContactDetails)
            .Include(c => c.PrimaryContactUser)
            .Where(c => c.Id == deal.BuyerCompanyId || c.Id == deal.SupplierCompanyId)
            .ToListAsync(cancellationToken);
        var poNumber = await _context.PurchaseOrders.AsNoTracking()
            .Where(p => p.DealId == deal.Id && p.Status == PurchaseOrderStatus.Active)
            .Select(p => p.Number)
            .FirstOrDefaultAsync(cancellationToken);

        DealPartyContact Party(Guid companyId)
        {
            var c = companies.FirstOrDefault(x => x.Id == companyId);
            var name = c is null ? "—" : (string.IsNullOrWhiteSpace(c.TradeName) ? c.LegalName : c.TradeName);
            if (c is null || !ContactVisibility.CanSeeCompanyContact(callerCompanyId, companyId, isAdmin, deal))
                return new DealPartyContact(name, c?.Governorate, c?.City, null, null, null);

            // First valid Egyptian mobile (corporate number, then the account owner's mobile); a landline is shown as entered.
            var normalized = EgyptianMobile.Normalize(c.ContactDetails?.CorporatePhone) ?? EgyptianMobile.Normalize(c.PrimaryContactUser?.PhoneNumber);
            var mobile = normalized ?? (!string.IsNullOrWhiteSpace(c.ContactDetails?.CorporatePhone) ? c.ContactDetails!.CorporatePhone : c.PrimaryContactUser?.PhoneNumber);
            var address = string.Join(", ", new[] { c.ContactDetails?.AddressLine1, c.ContactDetails?.AddressLine2 }.Where(s => !string.IsNullOrWhiteSpace(s)));
            return new DealPartyContact(name, c.Governorate, c.City,
                string.IsNullOrWhiteSpace(mobile) ? null : (normalized ?? mobile.Trim()),
                normalized?.TrimStart('+'),
                address.Length > 0 ? address : null,
                string.IsNullOrWhiteSpace(c.LegalName) ? null : c.LegalName.Trim());
        }

        return new DealContactsResponse(poNumber, isAdmin || ContactVisibility.IsDealConfirmed(deal), Party(deal.BuyerCompanyId), Party(deal.SupplierCompanyId));
    }

    // -------------------------------------------------------------------------
    // 3. Confirm Deal
    // -------------------------------------------------------------------------

    public async Task<DealDetailResponse> ConfirmDealAsync(
        Guid dealId,
        CancellationToken cancellationToken = default,
        string? deliveryAddress = null)
    {
        var (company, member) = await RequireApprovedCompanyAsync(cancellationToken);
        var now = _dateTimeProvider.UtcNow;
        var userId = _currentUser.Id;

        var deal = await _context.Deals
            .Include(d => d.Rfq)
            .Include(d => d.Offer)
            .Include(d => d.DirectPurchase)
            .Include(d => d.BuyerCompany)
                .ThenInclude(c => c!.PrimaryContactUser)
            .Include(d => d.SupplierCompany)
                .ThenInclude(c => c!.PrimaryContactUser)
            .Include(d => d.Disputes)
                .ThenInclude(dp => dp.OpenedByCompany)
            .FirstOrDefaultAsync(d => d.Id == dealId || d.DirectPurchaseId == dealId, cancellationToken)
            ?? throw new NotFoundException($"Deal with ID '{dealId}' was not found.");

        if (deal.BuyerCompanyId != company.Id && deal.SupplierCompanyId != company.Id)
        {
            throw new ForbiddenException("You are not a participant in this deal.");
        }

        if (deal.Status != OrderStatus.Confirmed || deal.IsPurchaseOrderConfirmed)
        {
            throw new ConflictException($"The purchase order cannot be confirmed in '{deal.Status}' status or after both parties confirmed it.")
                .WithCode(OrderStatusTransitions.InvalidTransitionCode);
        }

        var isBuyer = deal.BuyerCompanyId == company.Id;
        var isSupplier = deal.SupplierCompanyId == company.Id;

        if (isBuyer)
        {
            company.AssertCanOperateAsBuyer();
            if (member.Role != CompanyRole.Owner &&
                member.Role != CompanyRole.Admin &&
                member.Role != CompanyRole.ProcurementManager)
            {
                throw new ForbiddenException("Only company Owners, Admins, or Procurement Managers are authorized to confirm deals for the buyer.");
            }

            if (deal.ConfirmedByBuyerAtUtc.HasValue)
                throw new ConflictException("Your company already confirmed this purchase order.").WithCode("order.alreadyConfirmed");

            // The RFQ no longer asks for the exact address: the buyer gives it here, once, for this order.
            if (deal.Rfq is not null)
            {
                var address = deliveryAddress?.Trim();
                if (address is { Length: > 300 })
                    throw new DealZone.Application.Common.Exceptions.ValidationException(nameof(deliveryAddress), "Address must not exceed 300 characters.");
                if (!string.IsNullOrEmpty(address))
                    deal.Rfq.DeliveryAddress = address;
                else if (string.IsNullOrWhiteSpace(deal.Rfq.DeliveryAddress))
                    throw new DealZone.Application.Common.Exceptions.ValidationException(nameof(deliveryAddress), "The delivery address is required to confirm the purchase order.", ErrorCodes.DealDeliveryAddressRequired);
            }

            deal.ConfirmedByBuyerAtUtc = now;
            deal.ConfirmedByBuyerUserId = userId;
            deal.RecordEvent("po.confirmedByBuyer", OrderActor.Buyer, userId, now);
        }
        else if (isSupplier)
        {
            company.AssertCanOperateAsSupplier();
            if (member.Role != CompanyRole.Owner &&
                member.Role != CompanyRole.Admin &&
                member.Role != CompanyRole.SalesManager)
            {
                throw new ForbiddenException("Only company Owners, Admins, or Sales Managers are authorized to confirm deals for the supplier.");
            }

            if (deal.ConfirmedBySupplierAtUtc.HasValue)
                throw new ConflictException("Your company already confirmed this purchase order.").WithCode("order.alreadyConfirmed");
            deal.ConfirmedBySupplierAtUtc = now;
            deal.ConfirmedBySupplierUserId = userId;
            deal.RecordEvent("po.confirmedBySupplier", OrderActor.Supplier, userId, now);
        }

        // The party confirms a specific numbered PO (DZ-xxxx): make sure it is issued (saved with this change).
        var purchaseOrder = _purchaseOrders is null ? null : await _purchaseOrders.EnsureIssuedAsync(deal, cancellationToken);

        // Mutual confirmation check: both parties must confirm
        if (deal.IsPurchaseOrderConfirmed)
        {
            deal.ConfirmedAtUtc = now;
            if (purchaseOrder is not null)
                purchaseOrder.ConfirmedAtUtc = now; // the PO is locked from here on (never edited; reissue = new number)
            if (deal.DirectPurchase != null)
            {
                deal.DirectPurchase.Status = DirectPurchaseStatus.Confirmed;
            }
            _logger.LogInformation("Deal {DealNumber} has been mutually confirmed by both buyer and supplier.", deal.DealNumber);
            // The payment plan has no deposit (all on delivery): nothing to pay or confirm, so the deposit step is skipped.
            if (deal.DepositPercent == 0m && deal.Status == OrderStatus.Confirmed)
                deal.TransitionTo(OrderStatus.DepositPaid, OrderActor.System, null, now, "deposit.notRequired");
        }

        await _context.SaveChangesAsync(cancellationToken);

        // Detach 'deal' (and DirectPurchase if loaded) so the second SaveChangesAsync inside
        // NotificationService does not re-issue UPDATEs against stale RowVersions.
        _context.Entry(deal).State = EntityState.Detached;
        if (deal.DirectPurchase != null)
        {
            _context.Entry(deal.DirectPurchase).State = EntityState.Detached;
        }

        if (deal.IsPurchaseOrderConfirmed)
        {
            var reference = await OrderReference.NumberAsync(_context, deal, cancellationToken);
            await _notificationService.CreateNotificationsForCompanyMembersAsync(
                deal.BuyerCompanyId,
                [CompanyRole.Owner, CompanyRole.Admin, CompanyRole.ProcurementManager],
                NotificationType.DealConfirmed,
                "Deal Confirmed",
                $"Order {reference} has been mutually confirmed by both parties and is ready for fulfillment.",
                "Deal",
                deal.Id,
                $"deal_confirmed_{deal.Id}_buyer",
                cancellationToken);

            await _notificationService.CreateNotificationsForCompanyMembersAsync(
                deal.SupplierCompanyId,
                [CompanyRole.Owner, CompanyRole.Admin, CompanyRole.SalesManager],
                NotificationType.DealConfirmed,
                "Deal Confirmed",
                $"Order {reference} has been mutually confirmed by both parties and is ready for fulfillment.",
                "Deal",
                deal.Id,
                $"deal_confirmed_{deal.Id}_supplier",
                cancellationToken);

            if (deal.BuyerCompany?.PrimaryContactUser?.Email != null)
            {
                await _emailService.SendDealConfirmationAsync(
                    deal.BuyerCompany.PrimaryContactUser.Email,
                    deal.BuyerCompany.LegalName,
                    reference,
                    "Buyer",
                    cancellationToken);
            }

            if (deal.SupplierCompany?.PrimaryContactUser?.Email != null)
            {
                await _emailService.SendDealConfirmationAsync(
                    deal.SupplierCompany.PrimaryContactUser.Email,
                    deal.SupplierCompany.LegalName,
                    reference,
                    "Supplier",
                    cancellationToken);
            }
        }
        else
        {
            var counterpartyCompanyId = isBuyer ? deal.SupplierCompanyId : deal.BuyerCompanyId;
            var confirmingRole = isBuyer ? "Buyer" : "Supplier";

            await _notificationService.CreateNotificationsForCompanyMembersAsync(
                counterpartyCompanyId,
                null,
                NotificationType.DealConfirmationReceived,
                "Deal Confirmation Received",
                $"The {confirmingRole} has confirmed Deal {deal.DealNumber}. Please review and confirm the deal.",
                "Deal",
                deal.Id,
                $"deal_conf_recv_{deal.Id}_{company.Id}",
                cancellationToken);
        }

        return MapToDetailResponse(deal, company.Id) with { ReferenceNumber = await OrderReference.NumberAsync(_context, deal, cancellationToken) };
    }

    // -------------------------------------------------------------------------
    // 4. Start Deal (InProgress)
    // -------------------------------------------------------------------------

    /// <summary>Obsolete: "InProgress" is not part of the unified order status list. The supplier confirms
    /// the deposit receipt instead (Confirmed -> DepositPaid). Kept so old clients get a clear 409.</summary>
    public Task<DealDetailResponse> StartDealAsync(
        Guid dealId,
        CancellationToken cancellationToken = default)
        => throw new ConflictException("Starting a deal is no longer a separate step. The supplier confirms the deposit receipt instead.")
            .WithCode(OrderStatusTransitions.InvalidTransitionCode);

    // -------------------------------------------------------------------------
    // 4b. Mark Delivered (buyer: received and matches spec)
    // -------------------------------------------------------------------------

    public async Task<DealDetailResponse> MarkDeliveredAsync(
        Guid dealId,
        CancellationToken cancellationToken = default)
    {
        var (company, member) = await RequireApprovedCompanyAsync(cancellationToken);
        var deal = await LoadDealForActionAsync(dealId, cancellationToken);

        if (deal.BuyerCompanyId != company.Id)
            throw new ForbiddenException("Only the buyer company can confirm delivery.");
        if (member.Role is not (CompanyRole.Owner or CompanyRole.Admin or CompanyRole.ProcurementManager))
            throw new ForbiddenException("Only buyer Owners, Admins, or Procurement Managers can confirm delivery.");

        deal.TransitionTo(OrderStatus.Delivered, OrderActor.Buyer, _currentUser.Id, _dateTimeProvider.UtcNow, "delivery.receivedMatchesSpec");
        await RecordCommissionIfDeliveredAsync(deal, cancellationToken);
        await _context.SaveChangesAsync(cancellationToken);
        _context.Entry(deal).State = EntityState.Detached;

        await NotifyStatusChangedAsync(deal, notifyBuyer: true, notifySupplier: true, cancellationToken);
        return MapToDetailResponse(deal, company.Id) with { ReferenceNumber = await OrderReference.NumberAsync(_context, deal, cancellationToken) };
    }

    // -------------------------------------------------------------------------
    // 4c. Admin: move a deal (e.g. a Legacy one) along the transition table
    // -------------------------------------------------------------------------

    public async Task<DealDetailResponse> AdminChangeStatusAsync(
        Guid dealId,
        OrderStatus status,
        string? note,
        CancellationToken cancellationToken = default)
    {
        RequireSystemAdmin();
        var deal = await LoadDealForActionAsync(dealId, cancellationToken);
        var now = _dateTimeProvider.UtcNow;
        var trimmed = note?.Trim();
        deal.TransitionTo(status, OrderActor.Admin, _currentUser.Id, now,
            string.IsNullOrEmpty(trimmed) ? "admin.change" : "admin:" + trimmed[..Math.Min(trimmed.Length, 200)]);
        if (status == OrderStatus.Cancelled)
        {
            deal.CancelledAtUtc = now;
            deal.CancelledByUserId = _currentUser.Id;
        }
        await RecordCommissionIfDeliveredAsync(deal, cancellationToken);
        await _context.SaveChangesAsync(cancellationToken);
        _context.Entry(deal).State = EntityState.Detached;
        await NotifyStatusChangedAsync(deal, notifyBuyer: true, notifySupplier: true, cancellationToken);
        return MapToDetailResponse(deal, null) with { ReferenceNumber = await OrderReference.NumberAsync(_context, deal, cancellationToken) };
    }

    private async Task<Deal> LoadDealForActionAsync(Guid dealId, CancellationToken cancellationToken) =>
        await _context.Deals
            .Include(d => d.Rfq)
            .Include(d => d.Offer)
            .Include(d => d.DirectPurchase)
            .Include(d => d.BuyerCompany)
            .Include(d => d.SupplierCompany)
            .Include(d => d.Disputes)
                .ThenInclude(dp => dp.OpenedByCompany)
            .Include(d => d.StatusHistory)
            .FirstOrDefaultAsync(d => d.Id == dealId || d.DirectPurchaseId == dealId, cancellationToken)
        ?? throw new NotFoundException($"Deal with ID '{dealId}' was not found.");

    /// <summary>Bilingual "order status changed" notification (in-site) to the chosen parties.</summary>
    private async Task NotifyStatusChangedAsync(Deal deal, bool notifyBuyer, bool notifySupplier, CancellationToken cancellationToken)
    {
        var args = new Dictionary<string, string> { ["number"] = await OrderReference.NumberAsync(_context, deal, cancellationToken), ["status"] = "@orderStatus." + deal.Status };
        var template = new LocalizedText("notif.orderStatusChanged", args);
        var stamp = $"{deal.Id}_{deal.Status}_{_dateTimeProvider.UtcNow.Ticks}";
        if (notifyBuyer)
            await _notificationService.CreateLocalizedNotificationsForCompanyMembersAsync(
                deal.BuyerCompanyId, null, NotificationType.DealStatusChanged, template, "Deal", deal.Id, $"order_status_{stamp}_buyer", cancellationToken);
        if (notifySupplier)
            await _notificationService.CreateLocalizedNotificationsForCompanyMembersAsync(
                deal.SupplierCompanyId, null, NotificationType.DealStatusChanged, template, "Deal", deal.Id, $"order_status_{stamp}_supplier", cancellationToken);
    }

    // -------------------------------------------------------------------------
    // 5. Complete Deal
    // -------------------------------------------------------------------------

    public async Task<DealDetailResponse> CompleteDealAsync(
        Guid dealId,
        CancellationToken cancellationToken = default)
    {
        var (company, member) = await RequireApprovedCompanyAsync(cancellationToken);
        var now = _dateTimeProvider.UtcNow;
        var userId = _currentUser.Id;

        var deal = await _context.Deals
            .Include(d => d.Rfq)
            .Include(d => d.Offer)
            .Include(d => d.DirectPurchase)
            .Include(d => d.BuyerCompany)
                .ThenInclude(c => c!.PrimaryContactUser)
            .Include(d => d.SupplierCompany)
                .ThenInclude(c => c!.PrimaryContactUser)
            .Include(d => d.Disputes)
                .ThenInclude(dp => dp.OpenedByCompany)
            .FirstOrDefaultAsync(d => d.Id == dealId || d.DirectPurchaseId == dealId, cancellationToken)
            ?? throw new NotFoundException($"Deal with ID '{dealId}' was not found.");

        if (deal.BuyerCompanyId != company.Id && deal.SupplierCompanyId != company.Id)
        {
            throw new ForbiddenException("You are not a participant in this deal.");
        }

        var isBuyer = deal.BuyerCompanyId == company.Id;
        if (isBuyer)
        {
            if (member.Role != CompanyRole.Owner &&
                member.Role != CompanyRole.Admin &&
                member.Role != CompanyRole.ProcurementManager)
            {
                throw new ForbiddenException("Only company Owners, Admins, or Procurement Managers can complete deals.");
            }
        }
        else
        {
            if (member.Role != CompanyRole.Owner &&
                member.Role != CompanyRole.Admin &&
                member.Role != CompanyRole.SalesManager)
            {
                throw new ForbiddenException("Only company Owners, Admins, or Sales Managers can complete deals.");
            }
        }

        // Normally the order completes when the supplier confirms the balance receipt (PaymentReceiptService).
        // This direct step is only for orders with nothing left to pay (deposit = 100%).
        if (PaymentReceiptService.ComputeBalance(deal.AgreedPrice, _paymentSettings.DepositPercentFor(deal.DepositPercent)) > 0)
        {
            throw new ConflictException("The order completes when the supplier confirms the balance receipt.")
                .WithCode(ErrorCodes.ReceiptBalanceRequired);
        }

        deal.TransitionTo(OrderStatus.Completed, isBuyer ? OrderActor.Buyer : OrderActor.Supplier, userId, now, "order.completedNoBalance");
        deal.CompletedAtUtc = now;
        deal.CompletedByUserId = userId;
        if (deal.DirectPurchase != null)
        {
            deal.DirectPurchase.Status = DirectPurchaseStatus.Completed;
        }

        await _context.SaveChangesAsync(cancellationToken);
        _logger.LogInformation("Deal {DealNumber} has been marked Completed.", deal.DealNumber);

        await _notificationService.CreateNotificationsForCompanyMembersAsync(
            deal.BuyerCompanyId,
            null,
            NotificationType.DealCompleted,
            "Deal Completed",
            $"Deal {deal.DealNumber} has been marked Completed.",
            "Deal",
            deal.Id,
            $"deal_completed_{deal.Id}_buyer",
            cancellationToken);

        await _notificationService.CreateNotificationsForCompanyMembersAsync(
            deal.SupplierCompanyId,
            null,
            NotificationType.DealCompleted,
            "Deal Completed",
            $"Deal {deal.DealNumber} has been marked Completed.",
            "Deal",
            deal.Id,
            $"deal_completed_{deal.Id}_supplier",
            cancellationToken);

        return MapToDetailResponse(deal, company.Id) with { ReferenceNumber = await OrderReference.NumberAsync(_context, deal, cancellationToken) };
    }

    // -------------------------------------------------------------------------
    // 6. Cancel Deal
    // -------------------------------------------------------------------------

    public async Task<DealDetailResponse> CancelDealAsync(
        Guid dealId,
        CancelDealRequest request,
        CancellationToken cancellationToken = default)
    {
        var validationResult = await _cancelDealValidator.ValidateAsync(request, cancellationToken);
        if (!validationResult.IsValid)
        {
            throw new DealZone.Application.Common.Exceptions.ValidationException(validationResult.Errors);
        }

        var (company, member) = await RequireApprovedCompanyAsync(cancellationToken);
        var now = _dateTimeProvider.UtcNow;
        var userId = _currentUser.Id;

        var deal = await _context.Deals
            .Include(d => d.Rfq)
            .Include(d => d.Offer)
            .Include(d => d.DirectPurchase)
            .Include(d => d.BuyerCompany)
                .ThenInclude(c => c!.PrimaryContactUser)
            .Include(d => d.SupplierCompany)
                .ThenInclude(c => c!.PrimaryContactUser)
            .Include(d => d.Disputes)
                .ThenInclude(dp => dp.OpenedByCompany)
            .FirstOrDefaultAsync(d => d.Id == dealId || d.DirectPurchaseId == dealId, cancellationToken)
            ?? throw new NotFoundException($"Deal with ID '{dealId}' was not found.");

        if (deal.BuyerCompanyId != company.Id && deal.SupplierCompanyId != company.Id)
        {
            throw new ForbiddenException("You are not a participant in this deal.");
        }

        // Role check
        var isBuyer = deal.BuyerCompanyId == company.Id;
        if (isBuyer)
        {
            if (member.Role != CompanyRole.Owner &&
                member.Role != CompanyRole.Admin &&
                member.Role != CompanyRole.ProcurementManager)
            {
                throw new ForbiddenException("Only company Owners, Admins, or Procurement Managers can cancel deals.");
            }
        }
        else
        {
            if (member.Role != CompanyRole.Owner &&
                member.Role != CompanyRole.Admin &&
                member.Role != CompanyRole.SalesManager)
            {
                throw new ForbiddenException("Only company Owners, Admins, or Sales Managers can cancel deals.");
            }
        }

        var actor = isBuyer ? OrderActor.Buyer : OrderActor.Supplier;
        if (!OrderStatusTransitions.IsAllowed(deal.Status, OrderStatus.Cancelled, actor) && deal.Status != OrderStatus.Disputed)
        {
            throw new ConflictException($"The order cannot be cancelled by a party in '{deal.Status}' status.")
                .WithCode(OrderStatusTransitions.InvalidTransitionCode);
        }

        if (deal.Status == OrderStatus.Disputed)
        {
            throw new ConflictException("Cannot cancel a disputed deal directly. The dispute must be resolved by an administrator.");
        }

        // State-dependent cancellation policy
        if (deal.Status == OrderStatus.Confirmed && !deal.IsPurchaseOrderConfirmed)
        {
            // Unilateral cancellation permitted before both parties confirmed the purchase order
            deal.TransitionTo(OrderStatus.Cancelled, actor, userId, now, "cancel.beforePoConfirmed");
            deal.CancelledAtUtc = now;
            deal.CancelledByUserId = userId;
            deal.CancelledByCompanyId = company.Id;
            deal.CancellationReason = request.Reason;
            _logger.LogInformation("Deal {DealNumber} cancelled unilaterally while AwaitingConfirmation by company {CompanyId}.", deal.DealNumber, company.Id);
        }
        else if (deal.Status is OrderStatus.Confirmed or OrderStatus.DepositPaid)
        {
            // Controlled cancellation workflow
            if (!deal.CancellationRequestedByCompanyId.HasValue)
            {
                // First party requests cancellation
                deal.CancellationRequestedByCompanyId = company.Id;
                deal.CancellationRequestedByUserId = userId;
                deal.CancellationRequestedAtUtc = now;
                deal.CancellationRequestReason = request.Reason;
                _logger.LogInformation("Cancellation requested for Deal {DealNumber} by company {CompanyId}.", deal.DealNumber, company.Id);
            }
            else if (deal.CancellationRequestedByCompanyId.Value != company.Id)
            {
                // Counterparty agrees to the cancellation request -> Deal cancelled
                deal.TransitionTo(OrderStatus.Cancelled, actor, userId, now, "cancel.mutual");
                deal.CancelledAtUtc = now;
                deal.CancelledByUserId = userId;
                deal.CancelledByCompanyId = company.Id;
                deal.CancellationReason = $"Mutual agreement: {request.Reason} (Requested originally by counterparty: {deal.CancellationRequestReason})";
                _logger.LogInformation("Deal {DealNumber} cancelled by mutual agreement between buyer and supplier.", deal.DealNumber);
            }
            else
            {
                // Same party already requested cancellation
                throw new ConflictException("A cancellation request is already pending review by the counterparty.");
            }
        }

        if (deal.Status == OrderStatus.Cancelled && deal.DirectPurchase != null)
        {
            deal.DirectPurchase.Status = DirectPurchaseStatus.Cancelled;
        }

        await _context.SaveChangesAsync(cancellationToken);

        if (deal.Status == OrderStatus.Cancelled)
        {
            await _notificationService.CreateNotificationsForCompanyMembersAsync(
                deal.BuyerCompanyId,
                null,
                NotificationType.DealCancelled,
                "Deal Cancelled",
                $"Deal {deal.DealNumber} was cancelled. Reason: {deal.CancellationReason}",
                "Deal",
                deal.Id,
                $"deal_cancelled_{deal.Id}_{now.Ticks}_buyer",
                cancellationToken);

            await _notificationService.CreateNotificationsForCompanyMembersAsync(
                deal.SupplierCompanyId,
                null,
                NotificationType.DealCancelled,
                "Deal Cancelled",
                $"Deal {deal.DealNumber} was cancelled. Reason: {deal.CancellationReason}",
                "Deal",
                deal.Id,
                $"deal_cancelled_{deal.Id}_{now.Ticks}_supplier",
                cancellationToken);
        }
        else if (deal.CancellationRequestedByCompanyId.HasValue)
        {
            var counterpartyCompanyId = isBuyer ? deal.SupplierCompanyId : deal.BuyerCompanyId;
            await _notificationService.CreateNotificationsForCompanyMembersAsync(
                counterpartyCompanyId,
                null,
                NotificationType.DealCancellationRequested,
                "Deal Cancellation Requested",
                $"Cancellation was requested for Deal {deal.DealNumber}. Reason: {request.Reason}",
                "Deal",
                deal.Id,
                $"deal_cancel_req_{deal.Id}_{now.Ticks}",
                cancellationToken);
        }

        return MapToDetailResponse(deal, company.Id) with { ReferenceNumber = await OrderReference.NumberAsync(_context, deal, cancellationToken) };
    }

    // -------------------------------------------------------------------------
    // 7. Open Dispute (Participant)
    // -------------------------------------------------------------------------

    public async Task<DisputeDetailResponse> OpenDisputeAsync(
        Guid dealId,
        CreateDisputeRequest request,
        CancellationToken cancellationToken = default)
    {
        var validationResult = await _createDisputeValidator.ValidateAsync(request, cancellationToken);
        if (!validationResult.IsValid)
        {
            throw new DealZone.Application.Common.Exceptions.ValidationException(validationResult.Errors);
        }

        var (company, member) = await RequireApprovedCompanyAsync(cancellationToken);
        var now = _dateTimeProvider.UtcNow;
        var userId = _currentUser.Id!.Value;

        var deal = await _context.Deals
            .Include(d => d.Rfq)
            .Include(d => d.Offer)
            .Include(d => d.DirectPurchase)
            .Include(d => d.BuyerCompany)
            .Include(d => d.SupplierCompany)
            .FirstOrDefaultAsync(d => d.Id == dealId, cancellationToken)
            ?? throw new NotFoundException($"Deal with ID '{dealId}' was not found.");

        if (deal.BuyerCompanyId != company.Id && deal.SupplierCompanyId != company.Id)
        {
            throw new ForbiddenException("You are not a participant in this deal.");
        }

        var isBuyer = deal.BuyerCompanyId == company.Id;
        if (isBuyer)
        {
            if (member.Role != CompanyRole.Owner &&
                member.Role != CompanyRole.Admin &&
                member.Role != CompanyRole.ProcurementManager)
            {
                throw new ForbiddenException("Only company Owners, Admins, or Procurement Managers can open disputes.");
            }
        }
        else
        {
            if (member.Role != CompanyRole.Owner &&
                member.Role != CompanyRole.Admin &&
                member.Role != CompanyRole.SalesManager)
            {
                throw new ForbiddenException("Only company Owners, Admins, or Sales Managers can open disputes.");
            }
        }

        if (deal.Status == OrderStatus.Disputed)
        {
            throw new ConflictException("An active dispute already exists for this deal.")
                .WithCode(ErrorCodes.DisputeAlreadyOpen);
        }

        // "After Confirmed": the purchase order must be confirmed by both parties first.
        if (deal.Status == OrderStatus.Confirmed && !deal.IsPurchaseOrderConfirmed)
        {
            throw new ConflictException("A dispute can be opened only after both parties confirm the purchase order.")
                .WithCode(ErrorCodes.DisputeNotAllowedNow);
        }

        // Allowed from any status after Confirmed (table); previous status is kept for resumption.
        deal.TransitionTo(OrderStatus.Disputed, isBuyer ? OrderActor.Buyer : OrderActor.Supplier, userId, now, "dispute.opened");

        var dispute = new DealDispute
        {
            DealId = deal.Id,
            OpenedByCompanyId = company.Id,
            OpenedByUserId = userId,
            Category = request.Category,
            Reason = request.Category.ToString(),
            Description = request.Description,
            Status = DisputeStatus.Open,
            OpenedAtUtc = now
        };

        _context.DealDisputes.Add(dispute);
        await _context.SaveChangesAsync(cancellationToken);

        _logger.LogInformation("Dispute opened on Deal {DealNumber} by company {CompanyId} with category {Category}.",
            deal.DealNumber, company.Id, request.Category);

        var otherCompanyId = isBuyer ? deal.SupplierCompanyId : deal.BuyerCompanyId;
        await _notificationService.CreateLocalizedNotificationsForCompanyMembersAsync(
            otherCompanyId,
            null,
            NotificationType.DealDisputeOpened,
            new LocalizedText("notif.disputeOpened", new Dictionary<string, string>
            {
                ["number"] = await OrderReference.NumberAsync(_context, deal, cancellationToken),
                ["category"] = $"@legacy.disputeCategory.{request.Category}",
            }),
            "Deal",
            deal.Id,
            $"dispute_opened_{dispute.Id}",
            cancellationToken);

        return MapToDisputeDetailResponse(dispute, deal, company.Id);
    }

    // -------------------------------------------------------------------------
    // 8. Get Deal Disputes (Participant or Admin)
    // -------------------------------------------------------------------------

    public async Task<IReadOnlyList<DisputeSummaryResponse>> GetDealDisputesAsync(
        Guid dealId,
        CancellationToken cancellationToken = default)
    {
        var deal = await _context.Deals
            .AsNoTracking()
            .FirstOrDefaultAsync(d => d.Id == dealId, cancellationToken)
            ?? throw new NotFoundException($"Deal with ID '{dealId}' was not found.");

        Guid? callerCompanyId = null;

        if (!_currentUser.IsSystemAdmin)
        {
            var (company, _) = await RequireApprovedCompanyAsync(cancellationToken);
            callerCompanyId = company.Id;

            if (deal.BuyerCompanyId != company.Id && deal.SupplierCompanyId != company.Id)
            {
                throw new NotFoundException($"Deal with ID '{dealId}' was not found.");
            }
        }

        var disputes = await _context.DealDisputes
            .AsNoTracking()
            .Include(dp => dp.Deal)
            .Include(dp => dp.OpenedByCompany)
            .Where(dp => dp.DealId == dealId)
            .OrderByDescending(dp => dp.OpenedAtUtc)
            .ToListAsync(cancellationToken);

        return disputes.Select(dp => MapToDisputeSummaryResponse(dp, callerCompanyId)).ToList();
    }

    // -------------------------------------------------------------------------
    // 9. Admin: Get Disputes (Paginated)
    // -------------------------------------------------------------------------

    public async Task<PagedResult<DisputeDetailResponse>> GetAdminDisputesAsync(
        DisputeStatus? status,
        int pageNumber,
        int pageSize,
        CancellationToken cancellationToken = default)
    {
        RequireSystemAdmin();

        pageNumber = Math.Max(1, pageNumber);
        pageSize = Math.Clamp(pageSize, 1, 100);

        var query = _context.DealDisputes
            .AsNoTracking()
            .Include(dp => dp.Deal)
                .ThenInclude(d => d.BuyerCompany)
            .Include(dp => dp.Deal)
                .ThenInclude(d => d.SupplierCompany)
            .Include(dp => dp.OpenedByCompany)
            .AsQueryable();

        if (status.HasValue)
        {
            query = query.Where(dp => dp.Status == status.Value);
        }

        var totalCount = await query.CountAsync(cancellationToken);

        var disputes = await query
            .OrderByDescending(dp => dp.OpenedAtUtc)
            .Skip((pageNumber - 1) * pageSize)
            .Take(pageSize)
            .ToListAsync(cancellationToken);

        var items = disputes.Select(dp => MapToDisputeDetailResponse(dp, dp.Deal, null)).ToList();

        return PagedResult<DisputeDetailResponse>.Create(items, pageNumber, pageSize, totalCount);
    }

    // -------------------------------------------------------------------------
    // 10. Admin: Get Dispute By ID
    // -------------------------------------------------------------------------

    public async Task<DisputeDetailResponse> GetAdminDisputeByIdAsync(
        Guid disputeId,
        CancellationToken cancellationToken = default)
    {
        RequireSystemAdmin();

        var dispute = await _context.DealDisputes
            .AsNoTracking()
            .Include(dp => dp.Deal)
                .ThenInclude(d => d.BuyerCompany)
            .Include(dp => dp.Deal)
                .ThenInclude(d => d.SupplierCompany)
            .Include(dp => dp.OpenedByCompany)
            .FirstOrDefaultAsync(dp => dp.Id == disputeId, cancellationToken)
            ?? throw new NotFoundException($"Dispute with ID '{disputeId}' was not found.");

        return MapToDisputeDetailResponse(dispute, dispute.Deal, null);
    }

    // -------------------------------------------------------------------------
    // 11. Admin: Resolve Dispute
    // -------------------------------------------------------------------------

    public async Task<DisputeDetailResponse> ResolveDisputeAsync(
        Guid disputeId,
        ResolveDisputeRequest request,
        CancellationToken cancellationToken = default)
    {
        RequireSystemAdmin();

        var validationResult = await _resolveDisputeValidator.ValidateAsync(request, cancellationToken);
        if (!validationResult.IsValid)
        {
            throw new DealZone.Application.Common.Exceptions.ValidationException(validationResult.Errors);
        }

        var now = _dateTimeProvider.UtcNow;
        var adminUserId = _currentUser.Id;

        var dispute = await _context.DealDisputes
            .Include(dp => dp.Deal)
                .ThenInclude(d => d!.BuyerCompany)
                    .ThenInclude(c => c!.PrimaryContactUser)
            .Include(dp => dp.Deal)
                .ThenInclude(d => d!.SupplierCompany)
                    .ThenInclude(c => c!.PrimaryContactUser)
            .Include(dp => dp.OpenedByCompany)
            .FirstOrDefaultAsync(dp => dp.Id == disputeId, cancellationToken)
            ?? throw new NotFoundException($"Dispute with ID '{disputeId}' was not found.");

        if (dispute.Status == DisputeStatus.Resolved || dispute.Status == DisputeStatus.Dismissed)
        {
            throw new ConflictException("Dispute has already been resolved or closed.")
                .WithCode(ErrorCodes.DisputeClosed);
        }

        var deal = dispute.Deal
            ?? throw new NotFoundException($"Associated deal with ID '{dispute.DealId}' was not found.");

        // Every outcome goes through the transition table and is written to the status history.
        switch (request.Action)
        {
            case DisputeResolutionAction.ResumeDeal:
                deal.TransitionTo(deal.PreviousStatus ?? OrderStatus.Confirmed, OrderActor.Admin, adminUserId, now, "dispute.resumed");
                break;
            case DisputeResolutionAction.ReturnToStatus:
                deal.TransitionTo(request.TargetStatus!.Value, OrderActor.Admin, adminUserId, now, "dispute.returned");
                break;
            case DisputeResolutionAction.CancelDeal:
                deal.TransitionTo(OrderStatus.Cancelled, OrderActor.Admin, adminUserId, now, "dispute.cancelled");
                deal.CancelledAtUtc = now;
                deal.CancelledByUserId = adminUserId;
                deal.CancellationReason = $"Resolved by administrator: {request.ResolutionNotes}";
                break;
        }

        dispute.Status = DisputeStatus.Resolved;
        dispute.ResolutionAction = request.Action;
        dispute.ResolutionNotes = request.ResolutionNotes;
        dispute.ResolutionFavor = request.Favor;
        dispute.ResolutionTargetStatus = request.Action == DisputeResolutionAction.CancelDeal ? null : deal.Status;
        dispute.ResolvedAtUtc = now;
        dispute.ResolvedByUserId = adminUserId;

        if (request.Action != DisputeResolutionAction.CancelDeal)
            await RecordCommissionIfDeliveredAsync(deal, cancellationToken);

        await _context.SaveChangesAsync(cancellationToken);
        _logger.LogInformation("Dispute {DisputeId} resolved with {Action}: Deal {DealNumber} is now {Status}.",
            dispute.Id, request.Action, deal.DealNumber, deal.Status);

        // Both parties are told in-site and by e-mail (outbox), in their own language. No contact data.
        var template = new LocalizedText("notif.disputeResolved", new Dictionary<string, string>
        {
            ["number"] = deal.DealNumber,
            ["outcome"] = $"@dispute.outcome.{request.Action}",
            ["status"] = $"@orderStatus.{deal.Status}",
        });
        await _notificationService.CreateLocalizedNotificationsForCompanyMembersAsync(
            deal.BuyerCompanyId, null, NotificationType.DealDisputeResolved, template,
            "Deal", deal.Id, $"dispute_resolved_{dispute.Id}_buyer", cancellationToken);
        await _notificationService.CreateLocalizedNotificationsForCompanyMembersAsync(
            deal.SupplierCompanyId, null, NotificationType.DealDisputeResolved, template,
            "Deal", deal.Id, $"dispute_resolved_{dispute.Id}_supplier", cancellationToken);

        return MapToDisputeDetailResponse(dispute, deal, null);
    }

    // -------------------------------------------------------------------------
    // Helper Methods & Privacy Mappings
    // -------------------------------------------------------------------------

    private void RequireSystemAdmin()
    {
        if (!_currentUser.IsAuthenticated || !_currentUser.IsSystemAdmin)
        {
            throw new ForbiddenException("Only platform System Administrators are authorized to perform this operation.");
        }
    }

    private async Task<(Company company, CompanyMember member)> RequireApprovedCompanyAsync(
        CancellationToken cancellationToken)
    {
        if (!_currentUser.IsAuthenticated || !_currentUser.Id.HasValue)
        {
            throw new UnauthorizedException("User is not authenticated.");
        }

        var userId = _currentUser.Id.Value;

        var member = await _context.CompanyMembers
            .Include(m => m.Company)
            .FirstOrDefaultAsync(m => m.UserId == userId && m.IsActive, cancellationToken)
            ?? throw new UnauthorizedException("No active company membership found for the current user.");

        var company = member.Company;
        if (company == null || !company.CanPerformCommercialActivities)
        {
            throw new ForbiddenException("Only verified and approved companies are authorized to perform commercial marketplace activities.").WithCode(ErrorCodes.CompanyNotApproved);
        }

        return (company, member);
    }

    private static DealSummaryResponse MapToSummaryResponse(Deal deal, Guid? callerCompanyId)
    {
        var buyerName = GetSanitizedCompanyName(deal.BuyerCompany, callerCompanyId == deal.BuyerCompanyId);
        var supplierName = GetSanitizedCompanyName(deal.SupplierCompany, callerCompanyId == deal.SupplierCompanyId);

        string? materialCategory = deal.Rfq?.TargetCategory?.NameEn ?? deal.Rfq?.TargetCategory?.NameAr;
        string? deliveryZone = null;
        if (deal.Rfq != null && (!string.IsNullOrWhiteSpace(deal.Rfq.DeliveryCity) || !string.IsNullOrWhiteSpace(deal.Rfq.DeliveryGovernorate)))
        {
            deliveryZone = $"{deal.Rfq.DeliveryCity}, {deal.Rfq.DeliveryGovernorate}".Trim(',', ' ');
        }

        string? paymentTerms = null;
        int? leadTimeDays = null;
        bool? shippingIncluded = null;

        if (!string.IsNullOrWhiteSpace(deal.CommercialTermsSnapshotJson))
        {
            try
            {
                var snapshot = JsonSerializer.Deserialize<DealCommercialTermsSnapshot>(deal.CommercialTermsSnapshotJson);
                if (snapshot != null)
                {
                    paymentTerms = snapshot.PaymentTerms;
                    leadTimeDays = snapshot.DeliveryLeadTimeDays;
                    shippingIncluded = snapshot.ShippingIncluded;
                }
            }
            catch
            {
                // Fallback gracefully if snapshot JSON parsing fails
            }
        }

        var title = deal.Source switch
        {
            DealSource.DirectPurchase => deal.DirectPurchase?.CatalogProduct?.NameEn ?? "Direct Purchase",
            DealSource.ProductNegotiation => deal.ProductNegotiation?.CatalogProduct?.NameEn ?? "Negotiated Product Offer",
            _ => deal.Rfq?.Title ?? string.Empty
        };

        var rfqOrTenderNumber = deal.Source switch
        {
            DealSource.DirectPurchase => deal.DirectPurchase?.PurchaseNumber ?? string.Empty,
            DealSource.ProductNegotiation => deal.ProductNegotiation?.NegotiationNumber ?? string.Empty,
            _ => deal.Rfq?.RfqNumber ?? string.Empty
        };

        var offerOrBidNumber = deal.Source switch
        {
            DealSource.DirectPurchase => deal.DirectPurchase?.CatalogProduct?.Sku ?? string.Empty,
            DealSource.ProductNegotiation => deal.ProductNegotiation?.CatalogProduct?.Sku ?? string.Empty,
            _ => deal.Offer?.OfferNumber ?? string.Empty
        };

        return new DealSummaryResponse(
            deal.Id,
            deal.DealNumber,
            deal.RfqId,
            rfqOrTenderNumber,
            title,
            deal.OfferId,
            offerOrBidNumber,
            deal.BuyerCompanyId,
            buyerName,
            deal.SupplierCompanyId,
            supplierName,
            deal.AgreedPrice,
            deal.Currency,
            deal.Status.ToString(),
            deal.CreatedAtUtc,
            deal.ConfirmedAtUtc,
            deal.CompletedAtUtc,
            deal.CancelledAtUtc,
            materialCategory,
            deliveryZone,
            paymentTerms,
            leadTimeDays,
            shippingIncluded,
            deal.Source.ToString(),
            deal.DirectPurchaseId,
            deal.DirectPurchase?.PurchaseNumber,
            // P2 T-05: the category name in both languages; the UI picks by language.
            deal.Rfq?.TargetCategory?.NameAr ?? deal.Rfq?.TargetCategory?.NameEn);
    }

    private static DealDetailResponse MapToDetailResponse(Deal deal, Guid? callerCompanyId)
    {
        var buyerName = GetSanitizedCompanyName(deal.BuyerCompany, callerCompanyId == deal.BuyerCompanyId);
        var supplierName = GetSanitizedCompanyName(deal.SupplierCompany, callerCompanyId == deal.SupplierCompanyId);

        var title = deal.Source switch
        {
            DealSource.DirectPurchase => deal.DirectPurchase?.CatalogProduct?.NameEn ?? "Direct Purchase",
            DealSource.ProductNegotiation => deal.ProductNegotiation?.CatalogProduct?.NameEn ?? "Negotiated Product Offer",
            _ => deal.Rfq?.Title ?? string.Empty
        };

        var rfqOrTenderNumber = deal.Source switch
        {
            DealSource.DirectPurchase => deal.DirectPurchase?.PurchaseNumber ?? string.Empty,
            DealSource.ProductNegotiation => deal.ProductNegotiation?.NegotiationNumber ?? string.Empty,
            _ => deal.Rfq?.RfqNumber ?? string.Empty
        };

        var offerOrBidNumber = deal.Source switch
        {
            DealSource.DirectPurchase => deal.DirectPurchase?.CatalogProduct?.Sku ?? string.Empty,
            DealSource.ProductNegotiation => deal.ProductNegotiation?.CatalogProduct?.Sku ?? string.Empty,
            _ => deal.Offer?.OfferNumber ?? string.Empty
        };

        DealCommercialTermsSnapshot? terms = null;
        if (!string.IsNullOrWhiteSpace(deal.CommercialTermsSnapshotJson))
        {
            try
            {
                terms = JsonSerializer.Deserialize<DealCommercialTermsSnapshot>(deal.CommercialTermsSnapshotJson);
            }
            catch
            {
                // Fallback if parsing fails
            }
        }

        var disputes = deal.Disputes
            .Select(dp => MapToDisputeSummaryResponse(dp, callerCompanyId))
            .ToList();

        return new DealDetailResponse(
            deal.Id,
            deal.DealNumber,
            deal.RfqId,
            rfqOrTenderNumber,
            title,
            deal.OfferId,
            offerOrBidNumber,
            deal.OfferRevisionNumber,
            deal.BuyerCompanyId,
            buyerName,
            deal.SupplierCompanyId,
            supplierName,
            deal.AgreedPrice,
            deal.Currency,
            deal.Status.ToString(),
            deal.ConfirmedByBuyerAtUtc.HasValue,
            deal.ConfirmedByBuyerAtUtc,
            deal.ConfirmedBySupplierAtUtc.HasValue,
            deal.ConfirmedBySupplierAtUtc,
            deal.ConfirmedAtUtc,
            deal.StartedAtUtc,
            deal.CompletedAtUtc,
            deal.CancelledAtUtc,
            deal.CancellationReason,
            deal.CancellationRequestedByCompanyId,
            deal.CancellationRequestReason,
            deal.DeliveryTerms,
            deal.EstimatedDeliveryDateUtc,
            deal.CreatedAtUtc,
            terms,
            disputes,
            deal.Source.ToString(),
            deal.DirectPurchaseId,
            deal.DirectPurchase?.PurchaseNumber,
            deal.IsPurchaseOrderConfirmed,
            deal.StatusHistory
                .OrderBy(h => h.ChangedAtUtc)
                .Select(h => new OrderStatusHistoryResponse(h.FromStatus?.ToString(), h.ToStatus.ToString(), h.Actor.ToString(), h.Note, h.ChangedAtUtc))
                .ToList(),
            DirectOrder: deal.DirectPurchase is { } dp
                ? new DirectOrderInfo(dp.ListedUnitPrice ?? dp.UnitPrice, dp.UnitPrice, dp.Quantity, dp.VatRate, dp.TotalPrice, dp.SupplierResponseNote)
                : null);
    }

    private static DisputeSummaryResponse MapToDisputeSummaryResponse(DealDispute dispute, Guid? callerCompanyId)
    {
        var companyName = GetSanitizedCompanyName(dispute.OpenedByCompany, callerCompanyId == dispute.OpenedByCompanyId);

        return new DisputeSummaryResponse(
            dispute.Id,
            dispute.DealId,
            dispute.Deal?.DealNumber ?? string.Empty,
            dispute.OpenedByCompanyId,
            companyName,
            dispute.Category.ToString(),
            dispute.Reason,
            dispute.Description,
            dispute.Status.ToString(),
            dispute.OpenedAtUtc,
            dispute.ResolvedAtUtc,
            dispute.ResolutionNotes,
            dispute.ResolutionAction?.ToString(),
            dispute.ResponseNote,
            dispute.RespondedAtUtc);
    }

    private static DisputeDetailResponse MapToDisputeDetailResponse(DealDispute dispute, Deal deal, Guid? callerCompanyId)
    {
        var companyName = GetSanitizedCompanyName(dispute.OpenedByCompany, callerCompanyId == dispute.OpenedByCompanyId);

        DealSummaryResponse? dealSummary = null;
        if (deal != null)
        {
            dealSummary = MapToSummaryResponse(deal, callerCompanyId);
        }

        return new DisputeDetailResponse(
            dispute.Id,
            dispute.DealId,
            deal?.DealNumber ?? string.Empty,
            dispute.OpenedByCompanyId,
            companyName,
            dispute.Category.ToString(),
            dispute.Reason,
            dispute.Description,
            dispute.Status.ToString(),
            dispute.ResolutionAction?.ToString(),
            dispute.ResolutionNotes,
            dispute.ResolvedByUserId,
            dispute.OpenedAtUtc,
            dispute.ResolvedAtUtc,
            dealSummary,
            dispute.ResolutionTargetStatus?.ToString(),
            dispute.ResolutionFavor?.ToString(),
            dispute.RespondedByCompanyId,
            dispute.ResponseNote,
            dispute.RespondedAtUtc);
    }

    private static string GetSanitizedCompanyName(Company? company, bool isCallerCompany)
    {
        if (company == null) return "Verified Company";
        if (isCallerCompany)
        {
            return !string.IsNullOrWhiteSpace(company.TradeName) ? company.TradeName : company.LegalName;
        }
        return !string.IsNullOrWhiteSpace(company.TradeName) ? company.TradeName : "Verified Industrial Partner";
    }
}
