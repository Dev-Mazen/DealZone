using DealZone.Application.Common.Privacy;
using System.Text.Json;
using DealZone.Application.Common.Exceptions;
using DealZone.Application.Common.Interfaces;
using DealZone.Application.Common.Localization;
using DealZone.Application.Common.Models;
using DealZone.Application.Deals.DTOs;
using DealZone.Application.Purchasing.DTOs;
using DealZone.Domain.Catalog;
using DealZone.Domain.Companies;
using DealZone.Domain.Deals;
using DealZone.Domain.Exceptions;
using DealZone.Domain.Notifications;
using DealZone.Domain.Purchasing;
using DealZone.Infrastructure.Authorization;
using DealZone.Infrastructure.Options;
using DealZone.Infrastructure.Persistence;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;

namespace DealZone.Infrastructure.Services;

public class PurchasingService : IPurchasingService
{
    private readonly DealZoneDbContext _context;
    private readonly ICurrentUser _currentUser;
    private readonly IDateTimeProvider _dateTimeProvider;
    private readonly INotificationService _notificationService;
    private readonly PricingSettings _pricingSettings;
    private readonly ILogger<PurchasingService> _logger;

    private readonly PlatformSettings _platform;
    private readonly DirectPurchaseSettings _directPurchase;

    public PurchasingService(
        DealZoneDbContext context,
        ICurrentUser currentUser,
        IDateTimeProvider dateTimeProvider,
        INotificationService notificationService,
        IOptions<PricingSettings> pricingOptions,
        ILogger<PurchasingService> logger,
        IOptions<PlatformSettings>? platform = null,
        IOptions<DirectPurchaseSettings>? directPurchase = null)
    {
        _platform = platform?.Value ?? new PlatformSettings();
        _directPurchase = directPurchase?.Value ?? new DirectPurchaseSettings();
        _context = context;
        _currentUser = currentUser;
        _dateTimeProvider = dateTimeProvider;
        _notificationService = notificationService;
        _pricingSettings = pricingOptions.Value;
        _logger = logger;
    }

    public async Task<DirectPurchaseResponse> CreateDirectPurchaseAsync(
        CreateDirectPurchaseRequest request,
        CancellationToken cancellationToken = default)
    {
        var now = _dateTimeProvider.UtcNow;
        var (buyerCompany, buyerMember) = await RequireApprovedCompanyAsync(cancellationToken);
        buyerCompany.AssertCanOperateAsBuyer();

        // Role check: Buyer owner, admin, or procurement manager
        if (buyerMember.Role is not (CompanyRole.Owner or CompanyRole.Admin or CompanyRole.ProcurementManager))
        {
            throw new ForbiddenException("Only company Owners, Admins, and Procurement Managers can place direct purchase orders.");
        }

        // Idempotency: check if client provided ClientRequestId and we already created this purchase for this buyer company
        if (!string.IsNullOrWhiteSpace(request.ClientRequestId))
        {
            var trimmedReqId = request.ClientRequestId.Trim();
            var existing = await _context.DirectPurchases
                .AsNoTracking()
                .Include(p => p.CatalogProduct)
                    .ThenInclude(cp => cp.Material)
                        .ThenInclude(m => m.DefaultUnit)
                .Include(p => p.CatalogProduct)
                    .ThenInclude(cp => cp.Unit)
                .Include(p => p.BuyerCompany)
                .Include(p => p.SupplierCompany)
                .Include(p => p.Deal)
                .FirstOrDefaultAsync(p => p.BuyerCompanyId == buyerCompany.Id && p.ClientRequestId == trimmedReqId, cancellationToken);

            if (existing != null)
            {
                _logger.LogInformation("Returning existing direct purchase {PurchaseNumber} for idempotency key {ClientRequestId}", existing.PurchaseNumber, trimmedReqId);
                return MapDirectPurchase(existing, existing.CatalogProduct, existing.BuyerCompany, existing.SupplierCompany, existing.Deal, buyerCompany.Id);
            }
        }

        // Fetch catalog product with category, unit, material, and supplier company
        var product = await _context.CatalogProducts
            .Include(p => p.Category)
            .Include(p => p.Unit)
            .Include(p => p.Material)
                .ThenInclude(m => m!.Category)
            .Include(p => p.Material)
                .ThenInclude(m => m!.DefaultUnit)
            .Include(p => p.SupplierCompany)
            .FirstOrDefaultAsync(p => p.Id == request.CatalogProductId, cancellationToken)
            ?? throw new NotFoundException($"Catalog product {request.CatalogProductId} was not found.");

        // Sector gate: a product waiting for its sector to open cannot be ordered.
        if (await SectorGate.IsCategoryClosedAsync(_context, product.CategoryId, cancellationToken))
            throw new NotFoundException($"Catalog product {request.CatalogProductId} was not found.");

        if (!product.IsActive || product.IsArchived)
        {
            throw new ConflictException("The selected catalog product is not currently available for direct purchase.");
        }

        if (product.PricingMode == ProductPricingMode.Negotiable)
        {
            throw new ConflictException("This product has negotiable pricing and cannot be purchased directly. Please make an offer to negotiate terms with the supplier.");
        }

        // Ensure category is one of the three supported marketplace categories
        var categoryCode = product.Category?.Code ?? product.Material?.Category?.Code ?? string.Empty;
        if (!MarketplaceCategories.IsSupported(categoryCode))
        {
            throw new ConflictException($"Direct purchasing is only supported for the official marketplace categories (Textiles, Food, Metals). The product category '{categoryCode}' is not supported.");
        }

        // Validate supplier company is active and approved for commercial activities
        var supplier = product.SupplierCompany;
        if (supplier == null || !supplier.CanPerformCommercialActivities)
        {
            throw new ConflictException("The product supplier is not currently authorized for marketplace commercial activities.");
        }

        // Marketplace rule: Buyer cannot purchase products listed by their own company
        if (buyerCompany.Id == product.SupplierCompanyId)
        {
            throw new ConflictException("A company cannot purchase its own catalog products.");
        }

        var unitName = product.Unit?.Code ?? product.Material?.DefaultUnit?.Code ?? "ton";
        var unitNameAr = product.Unit?.NameAr ?? product.Material?.DefaultUnit?.NameAr ?? unitName;
        var unitNameEn = product.Unit?.NameEn ?? product.Material?.DefaultUnit?.NameEn ?? unitName;

        // Quantity constraints validation
        if (request.Quantity <= 0)
        {
            throw new ValidationException(nameof(request.Quantity), "Purchase quantity must be greater than zero.").WithCode(ErrorCodes.PurchaseQuantityInvalid);
        }

        if (request.Quantity < product.MinimumOrderQuantity)
        {
            throw new ValidationException(
                nameof(request.Quantity),
                $"Requested quantity ({request.Quantity:G29}) is less than the minimum order quantity ({product.MinimumOrderQuantity:G29} {unitName}).").WithCode(ErrorCodes.PurchaseBelowMoq);
        }

        if (product.PricingMode != ProductPricingMode.Fixed || !product.UnitPrice.HasValue)
        {
            throw new ValidationException(nameof(product.PricingMode), "This product is only available via price negotiation. Direct purchase is not supported.").WithCode(ErrorCodes.PurchaseNegotiationOnly);
        }

        if (product.AvailableQuantity.HasValue && request.Quantity > product.AvailableQuantity.Value)
        {
            throw new ConflictException(
                $"Requested quantity ({request.Quantity:G29}) exceeds available stock ({product.AvailableQuantity.Value:G29} {unitName}).");
        }

        // Server-side calculation — NEVER trust client-submitted prices
        // The buyer pays the supplier's price as it is (same as a deal from a quote); 0 unless configured.
        var vatRate = _pricingSettings.DirectOrderVatRate;
        var unitPrice = product.UnitPrice.Value;
        var subtotal = Math.Round(unitPrice * request.Quantity, 2);
        var vatAmount = Math.Round(subtotal * vatRate, 2);
        var totalPrice = subtotal + vatAmount;
        var currency = _platform.CurrencyOr(product.Currency);

        // Concurrency token & stock deduction
        if (product.AvailableQuantity.HasValue)
        {
            product.AvailableQuantity -= request.Quantity;
        }

        var purchaseNumber = $"DP-{now:yyyyMM}-{Guid.NewGuid().ToString("N")[..6].ToUpperInvariant()}";
        var dealNumber = $"DEAL-{now:yyyyMM}-{Guid.NewGuid().ToString("N")[..6].ToUpperInvariant()}";
        var estimatedDeliveryDate = now.AddDays(product.DeliveryLeadTimeDays);

        // Build product snapshot JSON
        var productSnapshot = new DirectPurchaseItemSnapshot(
            product.Id,
            product.Sku ?? string.Empty,
            product.NameAr,
            product.NameEn ?? product.NameAr,
            product.MaterialId,
            product.Material?.Code ?? (product.Sku ?? string.Empty),
            product.Material?.NameAr ?? product.NameAr,
            product.Material?.NameEn ?? (product.NameEn ?? product.NameAr),
            unitName,
            unitNameAr,
            unitNameEn,
            categoryCode,
            request.Quantity,
            unitPrice,
            subtotal,
            vatRate,
            vatAmount,
            totalPrice,
            currency,
            product.DeliveryLeadTimeDays,
            now);

        var productSnapshotJson = JsonSerializer.Serialize(productSnapshot);

        var directPurchase = new DirectPurchase
        {
            PurchaseNumber = purchaseNumber,
            ClientRequestId = request.ClientRequestId?.Trim(),
            BuyerCompanyId = buyerCompany.Id,
            BuyerUserId = _currentUser.Id!.Value,
            SupplierCompanyId = product.SupplierCompanyId,
            CatalogProductId = product.Id,
            Quantity = request.Quantity,
            UnitPrice = unitPrice,
            Subtotal = subtotal,
            VatRate = vatRate,
            VatAmount = vatAmount,
            TotalPrice = totalPrice,
            Currency = currency,
            DeliveryLeadTimeDays = product.DeliveryLeadTimeDays,
            EstimatedDeliveryDateUtc = estimatedDeliveryDate,
            DeliveryAddress = request.DeliveryAddress?.Trim(),
            Notes = request.Notes?.Trim(),
            ListedUnitPrice = unitPrice,
            ProductSnapshotJson = productSnapshotJson,
            Status = DirectPurchaseStatus.Submitted,
            CreatedAtUtc = now
        };

        _context.DirectPurchases.Add(directPurchase);

        // Build commercial terms snapshot for Deal
        var dealItemSnapshot = new DealItemSnapshot(
            product.Id,
            product.NameEn,
            unitPrice,
            request.Quantity,
            totalPrice,
            $"Material: {product.Material?.NameEn ?? product.NameEn} ({product.Material?.Code ?? product.Sku})",
            request.Notes?.Trim());

        var deliveryTermsSummary = $"Standard Delivery / Direct Purchase; Lead Time: {product.DeliveryLeadTimeDays} days";

        var termsSnapshot = new DealCommercialTermsSnapshot(
            directPurchase.Id,
            1,
            purchaseNumber,
            product.Id,
            product.Sku,
            product.NameEn,
            totalPrice,
            currency,
            product.DeliveryLeadTimeDays,
            false,
            DealZone.Application.Purchasing.DirectPurchaseTerms.StandardCode,
            deliveryTermsSummary,
            estimatedDeliveryDate,
            now.AddDays(_directPurchase.EffectiveValidityDays),
            request.Notes?.Trim(),
            [dealItemSnapshot]);

        var termsSnapshotJson = JsonSerializer.Serialize(termsSnapshot);

        var deal = new Deal
        {
            DealNumber = dealNumber,
            Source = DealSource.DirectPurchase,
            DirectPurchase = directPurchase,
            BuyerCompanyId = buyerCompany.Id,
            SupplierCompanyId = product.SupplierCompanyId,
            AgreedPrice = totalPrice,
            Currency = currency,
            Status = OrderStatus.AwaitingQuotes, // item 12: awaiting the supplier's confirmation of price, availability and quantity
            DeliveryTerms = deliveryTermsSummary,
            EstimatedDeliveryDateUtc = estimatedDeliveryDate,
            CommercialTermsSnapshotJson = termsSnapshotJson,
            CreatedAtUtc = now
        };

        deal.RecordCreated(_currentUser.Id, now, OrderActor.Buyer, OrderStatus.AwaitingQuotes);
        _context.Deals.Add(deal);

        try
        {
            await _context.SaveChangesAsync(cancellationToken);
        }
        catch (DbUpdateConcurrencyException ex)
        {
            _logger.LogWarning(ex, "Concurrency conflict during direct purchase for product {ProductId}", product.Id);
            throw new ConflictException("The product inventory or availability changed during your purchase request. Please refresh and try again.");
        }

        _logger.LogInformation(
            "Direct purchase {PurchaseNumber} created for buyer company {BuyerCompanyId} and supplier {SupplierCompanyId}. Deal {DealNumber} created.",
            directPurchase.PurchaseNumber, buyerCompany.Id, product.SupplierCompanyId, deal.DealNumber);

        // Notify the supplier (must confirm) and the buyer (order sent), in each reader's language.
        var args = new Dictionary<string, string>
        {
            ["number"] = await OrderReference.NumberAsync(_context, deal, cancellationToken),
            ["quantity"] = request.Quantity.ToString("G29", System.Globalization.CultureInfo.InvariantCulture),
        };
        await _notificationService.CreateLocalizedNotificationsForCompanyMembersAsync(
            product.SupplierCompanyId,
            [CompanyRole.Owner, CompanyRole.Admin, CompanyRole.SalesManager],
            NotificationType.DealCreated,
            new LocalizedText("notif.directOrder.received", args),
            "Deal",
            deal.Id,
            $"direct_purchase_created_{directPurchase.Id}_{product.SupplierCompanyId}",
            cancellationToken);

        await _notificationService.CreateLocalizedNotificationsForCompanyMembersAsync(
            buyerCompany.Id,
            [CompanyRole.Owner, CompanyRole.Admin, CompanyRole.ProcurementManager],
            NotificationType.DealCreated,
            new LocalizedText("notif.directOrder.sent", args),
            "Deal",
            deal.Id,
            $"direct_purchase_buyer_{directPurchase.Id}_{buyerCompany.Id}",
            cancellationToken);

        return MapDirectPurchase(directPurchase, product, buyerCompany, supplier, deal, buyerCompany.Id);
    }

    public async Task<PagedResult<DirectPurchaseResponse>> GetDirectPurchasesAsync(
        DirectPurchaseFilter filter,
        CancellationToken cancellationToken = default)
    {
        var (company, _) = await RequireApprovedCompanyAsync(cancellationToken);

        var query = _context.DirectPurchases
            .AsNoTracking()
            .Include(p => p.CatalogProduct)
                .ThenInclude(cp => cp.Material)
                    .ThenInclude(m => m.DefaultUnit)
            .Include(p => p.CatalogProduct)
                .ThenInclude(cp => cp.Unit)
            .Include(p => p.BuyerCompany)
            .Include(p => p.SupplierCompany)
            .Include(p => p.Deal)
            .Where(p => p.BuyerCompanyId == company.Id || p.SupplierCompanyId == company.Id);

        if (!string.IsNullOrWhiteSpace(filter.Status) &&
            Enum.TryParse<DirectPurchaseStatus>(filter.Status, true, out var status))
        {
            query = query.Where(p => p.Status == status);
        }

        var totalCount = await query.CountAsync(cancellationToken);

        var pageNumber = Math.Max(1, filter.PageNumber);
        var pageSize = Math.Clamp(filter.PageSize, 1, 100);

        var purchases = await query
            .OrderByDescending(p => p.CreatedAtUtc)
            .Skip((pageNumber - 1) * pageSize)
            .Take(pageSize)
            .ToListAsync(cancellationToken);

        var items = purchases.Select(p => MapDirectPurchase(p, p.CatalogProduct, p.BuyerCompany, p.SupplierCompany, p.Deal, company.Id)).ToList();

        return PagedResult<DirectPurchaseResponse>.Create(items, pageNumber, pageSize, totalCount);
    }

    public async Task<DirectPurchaseResponse> GetDirectPurchaseByIdAsync(
        Guid id,
        CancellationToken cancellationToken = default)
    {
        var (company, _) = await RequireApprovedCompanyAsync(cancellationToken);

        var purchase = await _context.DirectPurchases
            .AsNoTracking()
            .Include(p => p.CatalogProduct)
                .ThenInclude(cp => cp.Material)
                    .ThenInclude(m => m.DefaultUnit)
            .Include(p => p.CatalogProduct)
                .ThenInclude(cp => cp.Unit)
            .Include(p => p.BuyerCompany)
            .Include(p => p.SupplierCompany)
            .Include(p => p.Deal)
            .FirstOrDefaultAsync(p => p.Id == id, cancellationToken)
            ?? throw new NotFoundException($"Direct purchase {id} was not found.");

        if (purchase.BuyerCompanyId != company.Id && purchase.SupplierCompanyId != company.Id)
        {
            throw new NotFoundException($"Direct purchase {id} was not found.");
        }

        return MapDirectPurchase(purchase, purchase.CatalogProduct, purchase.BuyerCompany, purchase.SupplierCompany, purchase.Deal, company.Id);
    }

    private async Task<(Company company, CompanyMember member)> RequireApprovedCompanyAsync(CancellationToken cancellationToken)
    {
        var userId = _currentUser.Id ?? throw new UnauthorizedException("User is not authenticated.");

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

    private static string CompanyName(Company? c) =>
        c is null ? string.Empty : string.IsNullOrWhiteSpace(c.TradeName) ? c.LegalName : c.TradeName;

    // -------------------------------------------------------------------------
    // Item 12: the supplier confirms the direct order (or changes the price), the buyer accepts the new price
    // -------------------------------------------------------------------------

    public async Task<DirectPurchaseResponse> RespondToOrderAsync(Guid dealId, SupplierOrderResponseRequest request, CancellationToken cancellationToken = default)
    {
        var now = _dateTimeProvider.UtcNow;
        var (company, member) = await RequireApprovedCompanyAsync(cancellationToken);
        var deal = await LoadDirectOrderAsync(dealId, cancellationToken);
        if (deal.SupplierCompanyId != company.Id)
            throw new ForbiddenException("Only the supplier of this order can confirm it.");
        if (!CompanyActionRoleMap.SupplierSales.Contains(member.Role))
            throw new ForbiddenException("Only supplier Owners, Admins, or Sales Managers can confirm orders.");
        if (deal.Status != OrderStatus.AwaitingQuotes)
            throw new ConflictException("This order is not awaiting your confirmation.").WithCode(ErrorCodes.DirectOrderNotAwaitingSupplier);

        var note = CheckedNote(request.Note);
        var purchase = deal.DirectPurchase!;
        purchase.SupplierResponseNote = note;
        purchase.LastModifiedAtUtc = now;

        var newPrice = request.UnitPrice;
        if (newPrice is { } p && (p <= 0 || decimal.Round(p, 2) != p))
            throw new ValidationException(nameof(request.UnitPrice), "Enter a unit price greater than 0 with at most 2 decimals.", ErrorCodes.DirectOrderPriceInvalid);

        if (newPrice is null || newPrice.Value == purchase.UnitPrice)
        {
            deal.TransitionTo(OrderStatus.Confirmed, OrderActor.Supplier, _currentUser.Id, now, "directOrder.supplierConfirmed");
            purchase.Status = DirectPurchaseStatus.Confirmed;
            await SaveAsync(cancellationToken);
            await NotifyAsync(deal.BuyerCompanyId, "notif.directOrder.confirmed", deal, cancellationToken);
        }
        else
        {
            Reprice(deal, purchase, newPrice.Value);
            deal.TransitionTo(OrderStatus.QuotesReceived, OrderActor.Supplier, _currentUser.Id, now, "directOrder.priceChanged");
            await SaveAsync(cancellationToken);
            await NotifyAsync(deal.BuyerCompanyId, "notif.directOrder.priceChanged", deal, cancellationToken);
        }

        return await MapForViewerAsync(deal, company.Id, cancellationToken);
    }

    public async Task<DirectPurchaseResponse> AcceptRevisedPriceAsync(Guid dealId, CancellationToken cancellationToken = default)
    {
        var now = _dateTimeProvider.UtcNow;
        var (company, member) = await RequireApprovedCompanyAsync(cancellationToken);
        var deal = await LoadDirectOrderAsync(dealId, cancellationToken);
        if (deal.BuyerCompanyId != company.Id)
            throw new ForbiddenException("Only the buyer of this order can accept the new price.");
        if (!CompanyActionRoleMap.BuyerProcurement.Contains(member.Role))
            throw new ForbiddenException("Only buyer Owners, Admins, or Procurement Managers can accept the new price.");
        if (deal.Status != OrderStatus.QuotesReceived)
            throw new ConflictException("There is no new price waiting for your answer.").WithCode(ErrorCodes.DirectOrderNotAwaitingBuyer);

        deal.TransitionTo(OrderStatus.Confirmed, OrderActor.Buyer, _currentUser.Id, now, "directOrder.priceAccepted");
        deal.DirectPurchase!.Status = DirectPurchaseStatus.Confirmed;
        deal.DirectPurchase.LastModifiedAtUtc = now;
        await SaveAsync(cancellationToken);
        await NotifyAsync(deal.SupplierCompanyId, "notif.directOrder.priceAccepted", deal, cancellationToken);
        return await MapForViewerAsync(deal, company.Id, cancellationToken);
    }

    public async Task<DirectPurchaseResponse> DeclineOrderAsync(Guid dealId, DeclineDirectOrderRequest request, CancellationToken cancellationToken = default)
    {
        var now = _dateTimeProvider.UtcNow;
        var (company, member) = await RequireApprovedCompanyAsync(cancellationToken);
        var deal = await LoadDirectOrderAsync(dealId, cancellationToken);
        var isSupplier = deal.SupplierCompanyId == company.Id;
        var isBuyer = deal.BuyerCompanyId == company.Id;
        if (!isSupplier && !isBuyer)
            throw new ForbiddenException("You are not a party to this order.");
        if (!(isSupplier ? CompanyActionRoleMap.SupplierSales : CompanyActionRoleMap.BuyerProcurement).Contains(member.Role))
            throw new ForbiddenException("Your role cannot cancel this order.");
        // The supplier answers only while it awaits them; the buyer may withdraw before confirmation or reject a new price.
        var allowed = isSupplier ? deal.Status == OrderStatus.AwaitingQuotes
                                 : deal.Status is OrderStatus.AwaitingQuotes or OrderStatus.QuotesReceived;
        if (!allowed)
            throw new ConflictException("This order can no longer be declined here.").WithCode(ErrorCodes.DirectOrderNotAwaitingSupplier);

        var reason = CheckedNote(request.Reason)
            ?? throw new ValidationException(nameof(request.Reason), "Write a short reason.", ErrorCodes.DirectOrderReasonRequired);

        var actor = isSupplier ? OrderActor.Supplier : OrderActor.Buyer;
        deal.TransitionTo(OrderStatus.Cancelled, actor, _currentUser.Id, now, isSupplier ? "directOrder.declined" : "directOrder.withdrawn");
        deal.CancelledAtUtc = now;
        deal.CancelledByUserId = _currentUser.Id;
        deal.CancelledByCompanyId = company.Id;
        deal.CancellationReason = reason;
        var purchase = deal.DirectPurchase!;
        purchase.Status = DirectPurchaseStatus.Cancelled;
        purchase.LastModifiedAtUtc = now;
        if (isSupplier) purchase.SupplierResponseNote = reason;

        // Give the reserved stock back (it was taken when the order was placed).
        var product = await _context.CatalogProducts.FirstOrDefaultAsync(p => p.Id == purchase.CatalogProductId, cancellationToken);
        if (product?.AvailableQuantity is not null)
            product.AvailableQuantity += purchase.Quantity;

        await SaveAsync(cancellationToken);
        await NotifyAsync(isSupplier ? deal.BuyerCompanyId : deal.SupplierCompanyId,
            isSupplier ? "notif.directOrder.declined" : "notif.directOrder.withdrawn", deal, cancellationToken);
        return await MapForViewerAsync(deal, company.Id, cancellationToken);
    }

    private async Task<Deal> LoadDirectOrderAsync(Guid dealId, CancellationToken cancellationToken)
    {
        var deal = await _context.Deals
            .Include(d => d.DirectPurchase)
            .FirstOrDefaultAsync(d => d.Id == dealId || d.DirectPurchaseId == dealId, cancellationToken)
            ?? throw new NotFoundException($"Order '{dealId}' was not found.");
        if (deal.Source != DealSource.DirectPurchase || deal.DirectPurchase is null)
            throw new ConflictException("This order did not come from a direct purchase.").WithCode(ErrorCodes.DirectOrderNotDirect);
        return deal;
    }

    private static string? CheckedNote(string? text)
    {
        if (string.IsNullOrWhiteSpace(text)) return null;
        var t = text.Trim();
        if (t.Length > DealZone.Application.Purchasing.Validators.NegotiationNote.MaxLength)
            throw new ValidationException("Note", DealZone.Application.Purchasing.Validators.NegotiationNote.TooLongMessage, ErrorCodes.NegotiationNoteTooLong);
        if (DealZone.Application.Purchasing.Validators.NegotiationNote.ContainsContactInfo(t))
            throw new ValidationException("Note", DealZone.Application.Purchasing.Validators.NegotiationNote.ContactInfoMessage, ErrorCodes.NegotiationNoteContact);
        return t;
    }

    /// <summary>Recomputes the order with the supplier's unit price (VAT rate frozen at order time) and refreshes the deal snapshot.</summary>
    private static void Reprice(Deal deal, DirectPurchase purchase, decimal unitPrice)
    {
        purchase.ListedUnitPrice ??= purchase.UnitPrice;
        purchase.UnitPrice = unitPrice;
        purchase.Subtotal = Math.Round(unitPrice * purchase.Quantity, 2);
        purchase.VatAmount = Math.Round(purchase.Subtotal * purchase.VatRate, 2);
        purchase.TotalPrice = purchase.Subtotal + purchase.VatAmount;
        deal.AgreedPrice = purchase.TotalPrice;

        if (!string.IsNullOrWhiteSpace(deal.CommercialTermsSnapshotJson))
        {
            var snap = JsonSerializer.Deserialize<DealCommercialTermsSnapshot>(deal.CommercialTermsSnapshotJson);
            if (snap is not null)
            {
                var items = snap.Items.Select(i => i with { UnitPrice = unitPrice, TotalPrice = purchase.TotalPrice }).ToList();
                deal.CommercialTermsSnapshotJson = JsonSerializer.Serialize(snap with { TotalAmount = purchase.TotalPrice, Items = items });
            }
        }
    }

    private async Task SaveAsync(CancellationToken cancellationToken)
    {
        try
        {
            await _context.SaveChangesAsync(cancellationToken);
        }
        catch (DbUpdateConcurrencyException)
        {
            throw new ConflictException("The order changed meanwhile. Refresh and try again.");
        }
    }

    private async Task NotifyAsync(Guid companyId, string key, Deal deal, CancellationToken cancellationToken) =>
        await _notificationService.CreateLocalizedNotificationsForCompanyMembersAsync(
            companyId, null, NotificationType.DealStatusChanged,
            new LocalizedText(key, new Dictionary<string, string> { ["number"] = await OrderReference.NumberAsync(_context, deal, cancellationToken) }),
            "Deal", deal.Id, $"{key}_{deal.Id}_{_dateTimeProvider.UtcNow.Ticks}", cancellationToken);

    private async Task<DirectPurchaseResponse> MapForViewerAsync(Deal deal, Guid viewerCompanyId, CancellationToken cancellationToken)
    {
        var p = await _context.DirectPurchases.AsNoTracking()
            .Include(x => x.CatalogProduct).ThenInclude(cp => cp.Material).ThenInclude(m => m!.DefaultUnit)
            .Include(x => x.CatalogProduct).ThenInclude(cp => cp.Unit)
            .Include(x => x.BuyerCompany)
            .Include(x => x.SupplierCompany)
            .FirstAsync(x => x.Id == deal.DirectPurchaseId, cancellationToken);
        return MapDirectPurchase(p, p.CatalogProduct, p.BuyerCompany, p.SupplierCompany, deal, viewerCompanyId);
    }

    private static DirectPurchaseResponse MapDirectPurchase(
        DirectPurchase p,
        CatalogProduct prod,
        Company buyer,
        Company supplier,
        Deal? deal,
        Guid viewerCompanyId)
    {
        var canSeeBuyerContact = ContactVisibility.CanSeeBuyerContact(viewerCompanyId, p.BuyerCompanyId, false, deal);
        var unitCode = prod?.Unit?.Code ?? prod?.Material?.DefaultUnit?.Code ?? "ton";
        var unitNameAr = prod?.Unit?.NameAr ?? prod?.Material?.DefaultUnit?.NameAr ?? unitCode;
        var unitNameEn = prod?.Unit?.NameEn ?? prod?.Material?.DefaultUnit?.NameEn ?? unitCode;

        return new DirectPurchaseResponse(
            p.Id,
            p.PurchaseNumber,
            p.BuyerCompanyId,
            CompanyName(buyer),
            p.SupplierCompanyId,
            CompanyName(supplier),
            prod?.Id ?? Guid.Empty,
            prod?.Sku ?? string.Empty,
            prod?.NameAr ?? string.Empty,
            prod?.NameEn ?? string.Empty,
            prod?.Material?.Code ?? prod?.Sku ?? string.Empty,
            prod?.Material?.NameAr ?? prod?.NameAr ?? string.Empty,
            prod?.Material?.NameEn ?? prod?.NameEn ?? string.Empty,
            unitCode,
            unitNameAr,
            unitNameEn,
            p.Quantity,
            p.UnitPrice,
            p.Subtotal,
            p.VatRate,
            p.VatAmount,
            p.TotalPrice,
            p.Currency,
            p.DeliveryLeadTimeDays,
            p.EstimatedDeliveryDateUtc,
            canSeeBuyerContact ? p.DeliveryAddress : null,
            p.Notes,
            p.Status.ToString(),
            deal?.Id,
            deal?.DealNumber,
            p.CreatedAtUtc,
            deal?.Status.ToString(),
            p.ListedUnitPrice ?? p.UnitPrice,
            p.SupplierResponseNote);
    }
}
