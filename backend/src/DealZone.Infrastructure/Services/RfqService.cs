using Microsoft.Extensions.Options;
using DealZone.Infrastructure.Options;
using DealZone.Application.Common.Localization;
using DealZone.Application.Common.Privacy;
using System.Text.Json;
using DealZone.Application.Common.Exceptions;
using DealZone.Application.Common.Interfaces;
using DealZone.Application.Common.Models;
using DealZone.Application.Deals.DTOs;
using DealZone.Application.Rfqs.DTOs;
using DealZone.Domain.Catalog;
using DealZone.Domain.Common;
using DealZone.Domain.Companies;
using DealZone.Domain.Deals;
using DealZone.Domain.Exceptions;
using DealZone.Domain.Notifications;
using DealZone.Domain.Offers;
using DealZone.Domain.Rfqs;
using DealZone.Infrastructure.Persistence;
using DealZone.Infrastructure.Persistence.Extensions;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging;

namespace DealZone.Infrastructure.Services;

public class RfqService : IRfqService
{
    private readonly DealZoneDbContext _context;
    private readonly ICurrentUser _currentUser;
    private readonly INotificationService _notificationService;
    private readonly IDateTimeProvider _dateTimeProvider;
    private readonly IRfqNumberGenerator _rfqNumberGenerator;
    private readonly IRfqSupplierRouter _supplierRouter;
    private readonly ILogger<RfqService> _logger;

    private readonly PlatformSettings _platform;
    private readonly RfqSettings _rfqSettings;

    public RfqService(
        DealZoneDbContext context,
        ICurrentUser currentUser,
        INotificationService notificationService,
        IDateTimeProvider dateTimeProvider,
        IRfqNumberGenerator rfqNumberGenerator,
        IRfqSupplierRouter supplierRouter,
        ILogger<RfqService> logger,
        IOptions<PlatformSettings>? platform = null,
        IOptions<RfqSettings>? rfqSettings = null)
    {
        _platform = platform?.Value ?? new PlatformSettings();
        _rfqSettings = rfqSettings?.Value ?? new RfqSettings();
        _context = context;
        _currentUser = currentUser;
        _notificationService = notificationService;
        _dateTimeProvider = dateTimeProvider;
        _rfqNumberGenerator = rfqNumberGenerator;
        _supplierRouter = supplierRouter;
        _logger = logger;
    }

    // -------------------------------------------------------------------------
    // Create RFQ
    // -------------------------------------------------------------------------

    public async Task<RfqDetailResponse> CreateRfqAsync(
        CreateRfqRequest request,
        CancellationToken cancellationToken = default)
    {
        var (buyerCompany, _) = await RequireApprovedCompanyAsync(cancellationToken);
        buyerCompany.AssertCanOperateAsBuyer();
        var now = _dateTimeProvider.UtcNow;

        if (request.ClosingDateUtc <= now)
        {
            throw new ValidationException(nameof(request.ClosingDateUtc), "Closing date must be in the future.").WithCode(ErrorCodes.RfqClosingDatePast);
        }

        if (request.RequiredDeliveryDateUtc.HasValue && request.RequiredDeliveryDateUtc.Value < request.ClosingDateUtc)
        {
            throw new ValidationException(
                nameof(request.RequiredDeliveryDateUtc),
                "Required delivery date must be on or after the closing date.").WithCode(ErrorCodes.RfqDeliveryBeforeClosing);
        }

        if (request.PublishImmediately && (request.Items == null || request.Items.Count == 0))
        {
            throw new ValidationException("Items", "An RFQ must have at least one line item to be published.").WithCode(ErrorCodes.RfqItemsRequired);
        }

        if (request.TargetSupplierCompanyId.HasValue)
        {
            if (request.TargetSupplierCompanyId.Value == buyerCompany.Id)
            {
                throw new ValidationException(nameof(request.TargetSupplierCompanyId), "An RFQ cannot target the buyer's own company.").WithCode(ErrorCodes.RfqTargetOwn);
            }

            var targetSupplier = await _context.Companies
                .AsNoTracking()
                .FirstOrDefaultAsync(c => c.Id == request.TargetSupplierCompanyId.Value && !c.IsDeleted, cancellationToken)
                ?? throw new ValidationException(nameof(request.TargetSupplierCompanyId), $"Target supplier company '{request.TargetSupplierCompanyId.Value}' was not found.");

            if (targetSupplier.CompanyType != CompanyType.Supplier)
            {
                throw new ValidationException(nameof(request.TargetSupplierCompanyId), "The targeted company must be a registered Supplier.").WithCode(ErrorCodes.RfqTargetNotSupplier);
            }

            if (targetSupplier.VerificationStatus != CompanyVerificationStatus.Approved)
            {
                throw new ValidationException(nameof(request.TargetSupplierCompanyId), "The targeted supplier must be verified.").WithCode(ErrorCodes.RfqTargetNotVerified);
            }
        }

        await SectorGate.EnsureInCompanySectorAsync(
            _context, buyerCompany.SectorId,
            (request.Items ?? []).Select(i => i.CategoryId).Concat(request.TargetCategoryId.HasValue ? [request.TargetCategoryId.Value] : []),
            cancellationToken);

        var rfqNumber = await _rfqNumberGenerator.NextRfqNumberAsync(now, cancellationToken);

        // Demand test: remember that this RFQ was submitted while its sector was closed.
        var closedSectorDemand = request.PublishImmediately
            && await IsSectorClosedAsync(
                (request.Items ?? []).Select(i => i.CategoryId).Concat(request.TargetCategoryId.HasValue ? [request.TargetCategoryId.Value] : []),
                cancellationToken);

        var rfq = new Rfq
        {
            RfqNumber = rfqNumber,
            BuyerCompanyId = buyerCompany.Id,
            Title = request.Title.Trim(),
            Description = request.Description?.Trim(),
            Status = request.PublishImmediately ? RfqStatus.Published : RfqStatus.Draft,
            PublishedAtUtc = request.PublishImmediately ? now : null,
            TargetCategoryId = request.TargetCategoryId,
            DeliveryGovernorate = request.DeliveryGovernorate.Trim(),
            DeliveryGovernorateCode = await GovernorateCodes.ResolveAsync(_context, request.DeliveryGovernorate, cancellationToken),
            DeliveryCity = request.DeliveryCity.Trim(),
            DeliveryAddress = request.DeliveryAddress?.Trim() ?? string.Empty,
            ClosingDateUtc = request.ClosingDateUtc,
            RequiredDeliveryDateUtc = request.RequiredDeliveryDateUtc,
            TargetBudget = request.TargetBudget,
            Currency = _platform.CurrencyOr(request.Currency),
            Notes = request.Notes?.Trim(),
            TargetSupplierCompanyId = request.TargetSupplierCompanyId,
            ClosedSectorDemand = closedSectorDemand
        };

        if (request.Items != null && request.Items.Count > 0)
        {
            var lineNum = 1;
            foreach (var itemReq in request.Items)
            {
                var rfqItem = await BuildRfqItemAsync(itemReq, lineNum++, cancellationToken);
                rfqItem.RfqId = rfq.Id;
                _context.RfqItems.Add(rfqItem);
            }
        }

        _context.Rfqs.Add(rfq);
        await _context.SaveChangesAsync(cancellationToken);

        _logger.LogInformation(
            "Created RFQ {RfqNumber} ({RfqId}) in status {Status} for company {CompanyId}",
            rfq.RfqNumber, rfq.Id, rfq.Status, buyerCompany.Id);

        if (rfq.Status == RfqStatus.Published)
        {
            await NotifySuppliersOfPublishedRfqAsync(rfq, cancellationToken);
        }

        return await GetRfqDetailAsync(rfq.Id, buyerCompany.Id, cancellationToken);
    }

    // -------------------------------------------------------------------------
    // Update RFQ
    // -------------------------------------------------------------------------

    public async Task<RfqDetailResponse> UpdateRfqAsync(
        Guid id,
        UpdateRfqRequest request,
        CancellationToken cancellationToken = default)
    {
        var (buyerCompany, _) = await RequireApprovedCompanyAsync(cancellationToken);
        buyerCompany.AssertCanOperateAsBuyer();
        var now = _dateTimeProvider.UtcNow;

        var rfq = await _context.Rfqs
            .Include(r => r.Items)
            .FirstOrDefaultAsync(r => r.Id == id, cancellationToken)
            ?? throw new NotFoundException($"RFQ {id} was not found.");

        if (rfq.BuyerCompanyId != buyerCompany.Id)
        {
            throw new ForbiddenException("You do not have permission to modify this RFQ.");
        }

        if (rfq.Status is RfqStatus.Closed or RfqStatus.Cancelled)
        {
            throw new ConflictException($"Cannot modify an RFQ in {rfq.Status} status.");
        }

        if (request.ClosingDateUtc <= now)
        {
            throw new ValidationException(nameof(request.ClosingDateUtc), "Closing date must be in the future.").WithCode(ErrorCodes.RfqClosingDatePast);
        }

        if (request.RequiredDeliveryDateUtc.HasValue && request.RequiredDeliveryDateUtc.Value < request.ClosingDateUtc)
        {
            throw new ValidationException(
                nameof(request.RequiredDeliveryDateUtc),
                "Required delivery date must be on or after the closing date.").WithCode(ErrorCodes.RfqDeliveryBeforeClosing);
        }

        await SectorGate.EnsureInCompanySectorAsync(
            _context, buyerCompany.SectorId,
            (request.Items ?? []).Select(i => i.CategoryId).Concat(request.TargetCategoryId.HasValue ? [request.TargetCategoryId.Value] : []),
            cancellationToken);

        rfq.Title = request.Title.Trim();
        rfq.Description = request.Description?.Trim();
        rfq.TargetCategoryId = request.TargetCategoryId;
        rfq.DeliveryGovernorate = request.DeliveryGovernorate.Trim();
        rfq.DeliveryGovernorateCode = await GovernorateCodes.ResolveAsync(_context, request.DeliveryGovernorate, cancellationToken);
        rfq.DeliveryCity = request.DeliveryCity.Trim();
        rfq.DeliveryAddress = request.DeliveryAddress?.Trim() ?? rfq.DeliveryAddress;
        rfq.ClosingDateUtc = request.ClosingDateUtc;
        rfq.RequiredDeliveryDateUtc = request.RequiredDeliveryDateUtc;
        rfq.TargetBudget = request.TargetBudget;
        rfq.Currency = _platform.CurrencyOr(request.Currency);
        rfq.Notes = request.Notes?.Trim();

        // Line items can be replaced or modified only if in Draft status
        if (request.Items != null && request.Items.Count > 0)
        {
            if (rfq.Status != RfqStatus.Draft)
            {
                throw new ConflictException("Line items cannot be modified after an RFQ is published.");
            }

            _context.RfqItems.RemoveRange(rfq.Items);
            rfq.Items.Clear();

            var lineNum = 1;
            foreach (var itemReq in request.Items)
            {
                var rfqItem = await BuildRfqItemAsync(itemReq, lineNum++, cancellationToken);
                rfqItem.RfqId = rfq.Id;
                _context.RfqItems.Add(rfqItem);
            }
        }

        await _context.SaveChangesAsync(cancellationToken);

        _logger.LogInformation("Updated RFQ {RfqNumber} ({RfqId})", rfq.RfqNumber, rfq.Id);

        return await GetRfqDetailAsync(rfq.Id, buyerCompany.Id, cancellationToken);
    }

    // -------------------------------------------------------------------------
    // Get RFQ by ID
    // -------------------------------------------------------------------------

    public async Task<RfqDetailResponse> GetRfqByIdAsync(Guid id, CancellationToken cancellationToken = default)
    {
        var (callerCompany, _) = await RequireApprovedCompanyAsync(cancellationToken);

        var rfq = await _context.Rfqs
            .AsNoTracking()
            .Include(r => r.BuyerCompany)
            .Include(r => r.TargetSupplierCompany)
            .Include(r => r.TargetCategory)
            .Include(r => r.Items)
                .ThenInclude(i => i.Category)
            .Include(r => r.Items)
                .ThenInclude(i => i.Material)
            .Include(r => r.Items)
                .ThenInclude(i => i.UnitOfMeasure)
            .FirstOrDefaultAsync(r => r.Id == id, cancellationToken)
            ?? throw new NotFoundException($"RFQ {id} was not found.");

        var isOwner = rfq.BuyerCompanyId == callerCompany.Id;

        // If not owner: must be Published and not deleted.
        // Furthermore, if it is a targeted RFQ, only the targeted supplier can view it.
        if (!isOwner)
        {
            if (rfq.Status != RfqStatus.Published || rfq.IsWaitingForSector)
            {
                throw new NotFoundException($"RFQ {id} was not found.");
            }

            if (rfq.TargetSupplierCompanyId.HasValue && rfq.TargetSupplierCompanyId.Value != callerCompany.Id)
            {
                throw new NotFoundException($"RFQ {id} was not found.");
            }
        }

        // Buyer contact data (full delivery address) only after a confirmed deal with this supplier.
        var canSeeBuyerContact = isOwner;
        if (!isOwner)
        {
            var deals = await _context.Deals
                .AsNoTracking()
                .Where(d => d.RfqId == rfq.Id && d.SupplierCompanyId == callerCompany.Id)
                .ToListAsync(cancellationToken);
            canSeeBuyerContact = deals.Any(d => ContactVisibility.CanSeeBuyerContact(callerCompany.Id, rfq.BuyerCompanyId, false, d));
        }

        var specFields = await SpecTemplates.FieldsByCategoryAsync(_context, rfq.Items.Select(i => i.CategoryId), cancellationToken);
        return MapToDetailResponse(rfq, isOwner, canSeeBuyerContact: canSeeBuyerContact, specFields: specFields,
            sectorClosed: await IsSectorClosedAsync(rfq, cancellationToken));
    }

    // -------------------------------------------------------------------------
    // Get My RFQs (Buyer View)
    // -------------------------------------------------------------------------

    public async Task<PagedResult<RfqSummaryResponse>> GetMyRfqsAsync(
        MyRfqFilter filter,
        CancellationToken cancellationToken = default)
    {
        var (buyerCompany, _) = await RequireApprovedCompanyAsync(cancellationToken);

        var query = _context.Rfqs
            .AsNoTracking()
            .Include(r => r.BuyerCompany)
            .Include(r => r.TargetCategory)
            .Include(r => r.Items)
            .Where(r => r.BuyerCompanyId == buyerCompany.Id);

        if (!string.IsNullOrWhiteSpace(filter.Status))
        {
            if (!Enum.TryParse<RfqStatus>(filter.Status, true, out var status))
            {
                throw new ValidationException(nameof(filter.Status), $"Invalid RFQ status '{filter.Status}'.");
            }
            query = query.Where(r => r.Status == status);
        }

        if (filter.CategoryId.HasValue)
        {
            query = query.Where(r => r.TargetCategoryId == filter.CategoryId.Value ||
                                     r.Items.Any(i => i.CategoryId == filter.CategoryId.Value));
        }

        if (!string.IsNullOrWhiteSpace(filter.SearchTerm))
        {
            var search = filter.SearchTerm.Trim().ToLower();
            query = query.Where(r =>
                r.Title.ToLower().Contains(search) ||
                r.RfqNumber.ToLower().Contains(search) ||
                (r.Description != null && r.Description.ToLower().Contains(search)));
        }

        var totalCount = await query.CountAsync(cancellationToken);

        query = filter.SortBy?.ToLowerInvariant() switch
        {
            "closingdate" => filter.SortDescending ? query.OrderByDescending(r => r.ClosingDateUtc) : query.OrderBy(r => r.ClosingDateUtc),
            "status" => filter.SortDescending ? query.OrderByDescending(r => r.Status) : query.OrderBy(r => r.Status),
            "title" => filter.SortDescending ? query.OrderByDescending(r => r.Title) : query.OrderBy(r => r.Title),
            _ => filter.SortDescending ? query.OrderByDescending(r => r.CreatedAtUtc) : query.OrderByDescending(r => r.CreatedAtUtc)
        };

        var pageNumber = Math.Max(1, filter.PageNumber);
        var pageSize = Math.Clamp(filter.PageSize, 1, 100);

        var items = await query
            .Skip((pageNumber - 1) * pageSize)
            .Take(pageSize)
            .Select(r => MapToSummaryResponse(r))
            .ToListAsync(cancellationToken);

        return PagedResult<RfqSummaryResponse>.Create(items, pageNumber, pageSize, totalCount);
    }

    // -------------------------------------------------------------------------
    // Discover RFQs (Approved Supplier View)
    // -------------------------------------------------------------------------

    public async Task<PagedResult<RfqSummaryResponse>> DiscoverRfqsAsync(
        RfqDiscoveryFilter filter,
        CancellationToken cancellationToken = default)
    {
        // Only approved suppliers/companies can discover published RFQs
        var (callerCompany, _) = await RequireApprovedCompanyAsync(cancellationToken);

        var now = _dateTimeProvider.UtcNow;

        var query = _context.Rfqs
            .AsNoTracking()
            .Include(r => r.BuyerCompany)
            .Include(r => r.TargetCategory)
            .Include(r => r.Items)
            .Where(r => r.Status == RfqStatus.Published && r.ClosingDateUtc > now)
            .VisibleToSupplier(callerCompany.Id)
            .NotWaitingForSector();

        // Sector gate: RFQs that only concern closed sectors are not offered to suppliers.
        var closedCategoryIds = await SectorGate.ClosedCategoryIdsAsync(_context, cancellationToken);
        if (closedCategoryIds.Count > 0)
        {
            query = query.Where(r => r.Items.Any(i => !closedCategoryIds.Contains(i.CategoryId))
                                     || (r.TargetCategoryId != null && !closedCategoryIds.Contains(r.TargetCategoryId.Value)));
        }

        if (filter.CategoryId.HasValue)
        {
            query = query.Where(r => r.TargetCategoryId == filter.CategoryId.Value ||
                                     r.Items.Any(i => i.CategoryId == filter.CategoryId.Value));
        }

        if (filter.MaterialId.HasValue)
        {
            query = query.Where(r => r.Items.Any(i => i.MaterialId == filter.MaterialId.Value));
        }

        if (!string.IsNullOrWhiteSpace(filter.Governorate))
        {
            var gov = filter.Governorate.Trim().ToLower();
            var govCode = await GovernorateCodes.ResolveAsync(_context, filter.Governorate, cancellationToken);
            query = query.Where(r => (govCode != null && r.DeliveryGovernorateCode == govCode) || r.DeliveryGovernorate.ToLower().Contains(gov));
        }

        if (!string.IsNullOrWhiteSpace(filter.City))
        {
            var city = filter.City.Trim().ToLower();
            query = query.Where(r => r.DeliveryCity.ToLower().Contains(city));
        }

        if (filter.ClosingBeforeUtc.HasValue)
        {
            query = query.Where(r => r.ClosingDateUtc <= filter.ClosingBeforeUtc.Value);
        }

        if (!string.IsNullOrWhiteSpace(filter.SearchTerm))
        {
            var search = filter.SearchTerm.Trim().ToLower();
            query = query.Where(r =>
                r.Title.ToLower().Contains(search) ||
                r.RfqNumber.ToLower().Contains(search) ||
                (r.Description != null && r.Description.ToLower().Contains(search)) ||
                r.Items.Any(i => i.MaterialName.ToLower().Contains(search) || i.Specifications.ToLower().Contains(search)));
        }

        var totalCount = await query.CountAsync(cancellationToken);

        query = filter.SortBy?.ToLowerInvariant() switch
        {
            "closingdate" => filter.SortDescending ? query.OrderByDescending(r => r.ClosingDateUtc) : query.OrderBy(r => r.ClosingDateUtc),
            "title" => filter.SortDescending ? query.OrderByDescending(r => r.Title) : query.OrderBy(r => r.Title),
            "governorate" => filter.SortDescending ? query.OrderByDescending(r => r.DeliveryGovernorate) : query.OrderBy(r => r.DeliveryGovernorate),
            _ => filter.SortDescending ? query.OrderByDescending(r => r.PublishedAtUtc) : query.OrderByDescending(r => r.PublishedAtUtc)
        };

        var pageNumber = Math.Max(1, filter.PageNumber);
        var pageSize = Math.Clamp(filter.PageSize, 1, 100);

        var items = await query
            .Skip((pageNumber - 1) * pageSize)
            .Take(pageSize)
            .Select(r => MapToSummaryResponse(r))
            .ToListAsync(cancellationToken);

        return PagedResult<RfqSummaryResponse>.Create(items, pageNumber, pageSize, totalCount);
    }

    // -------------------------------------------------------------------------
    // Lifecycle Operations
    // -------------------------------------------------------------------------

    public async Task<RfqDetailResponse> PublishRfqAsync(Guid id, CancellationToken cancellationToken = default)
    {
        var (buyerCompany, _) = await RequireApprovedCompanyAsync(cancellationToken);
        buyerCompany.AssertCanOperateAsBuyer();
        var now = _dateTimeProvider.UtcNow;

        var rfq = await _context.Rfqs
            .Include(r => r.Items)
            .FirstOrDefaultAsync(r => r.Id == id, cancellationToken)
            ?? throw new NotFoundException($"RFQ {id} was not found.");

        if (rfq.BuyerCompanyId != buyerCompany.Id)
        {
            throw new ForbiddenException("You do not have permission to publish this RFQ.");
        }

        if (rfq.Status != RfqStatus.Draft)
        {
            throw new ConflictException($"Cannot publish an RFQ in {rfq.Status} status. Only Draft RFQs can be published.");
        }

        if (rfq.Items.Count == 0)
        {
            throw new ValidationException("Items", "Cannot publish an RFQ without at least one line item.").WithCode(ErrorCodes.RfqItemsRequired);
        }

        if (rfq.ClosingDateUtc <= now)
        {
            throw new ValidationException(nameof(rfq.ClosingDateUtc), "Closing date must be in the future to publish.").WithCode(ErrorCodes.RfqClosingDatePast);
        }

        rfq.Status = RfqStatus.Published;
        rfq.PublishedAtUtc = now;
        rfq.ClosedSectorDemand = await IsSectorClosedAsync(rfq, cancellationToken);

        await _context.SaveChangesAsync(cancellationToken);

        _logger.LogInformation("Published RFQ {RfqNumber} ({RfqId})", rfq.RfqNumber, rfq.Id);

        await NotifySuppliersOfPublishedRfqAsync(rfq, cancellationToken);

        return await GetRfqDetailAsync(rfq.Id, buyerCompany.Id, cancellationToken);
    }

    public async Task<RfqDetailResponse> ConfirmWaitingDemandAsync(
        Guid id, ConfirmWaitingDemandRequest? request, CancellationToken cancellationToken = default)
    {
        var (buyerCompany, _) = await RequireApprovedCompanyAsync(cancellationToken);
        buyerCompany.AssertCanOperateAsBuyer();
        var now = _dateTimeProvider.UtcNow;

        var rfq = await _context.Rfqs
            .Include(r => r.Items)
            .FirstOrDefaultAsync(r => r.Id == id && !r.IsDeleted, cancellationToken)
            ?? throw new NotFoundException($"RFQ {id} was not found.");
        if (rfq.BuyerCompanyId != buyerCompany.Id)
            throw new ForbiddenException("You do not have permission to confirm this RFQ.");

        // Idempotent: a second click returns the RFQ as it is.
        if (rfq.ClosedSectorDemand && rfq.DemandConfirmedAtUtc != null)
            return await GetRfqDetailAsync(rfq.Id, buyerCompany.Id, cancellationToken);

        if (!rfq.ClosedSectorDemand || rfq.Status is not (RfqStatus.Published or RfqStatus.Closed))
            throw new ConflictException("This RFQ is not waiting for a sector.").WithCode(ErrorCodes.RfqNotWaiting);

        if (await IsSectorClosedAsync(rfq, cancellationToken))
            throw new ConflictException("The sector has not opened yet.").WithCode(ErrorCodes.RfqSectorStillClosed);

        var days = request?.ClosingDays is > 0 and <= 90 ? request.ClosingDays.Value : _rfqSettings.EffectiveConfirmedDemandDays;
        rfq.DemandConfirmedAtUtc = now;
        rfq.Status = RfqStatus.Published;
        rfq.PublishedAtUtc = now;
        rfq.ClosingDateUtc = now.AddDays(days);
        if (rfq.RequiredDeliveryDateUtc is { } needed && needed < rfq.ClosingDateUtc) rfq.RequiredDeliveryDateUtc = null;
        await _context.SaveChangesAsync(cancellationToken);

        _logger.LogInformation("Waiting demand {RfqNumber} confirmed by the buyer; routing it now.", rfq.RfqNumber);
        await NotifySuppliersOfPublishedRfqAsync(rfq, cancellationToken);
        return await GetRfqDetailAsync(rfq.Id, buyerCompany.Id, cancellationToken);
    }

    public async Task<RfqDetailResponse> CloseRfqAsync(Guid id, CancellationToken cancellationToken = default)
    {
        var (buyerCompany, _) = await RequireApprovedCompanyAsync(cancellationToken);

        var rfq = await _context.Rfqs
            .FirstOrDefaultAsync(r => r.Id == id, cancellationToken)
            ?? throw new NotFoundException($"RFQ {id} was not found.");

        if (rfq.BuyerCompanyId != buyerCompany.Id)
        {
            throw new ForbiddenException("You do not have permission to close this RFQ.");
        }

        if (rfq.Status != RfqStatus.Published)
        {
            throw new ConflictException($"Cannot close an RFQ in {rfq.Status} status. Only Published RFQs can be closed.");
        }

        rfq.Status = RfqStatus.Closed;
        await _context.SaveChangesAsync(cancellationToken);

        _logger.LogInformation("Closed RFQ {RfqNumber} ({RfqId})", rfq.RfqNumber, rfq.Id);

        // Notify suppliers who submitted offers on this RFQ
        var closedSupplierIds = await _context.Offers
            .AsNoTracking()
            .Where(o => o.RfqId == rfq.Id)
            .Select(o => o.SupplierCompanyId)
            .Distinct()
            .ToListAsync(cancellationToken);

        foreach (var supplierId in closedSupplierIds)
        {
            await _notificationService.CreateNotificationsForCompanyMembersAsync(
                supplierId,
                null,
                NotificationType.RfqClosed,
                "RFQ Closed",
                $"RFQ '{rfq.Title}' ({rfq.RfqNumber}) has been closed.",
                "Rfq",
                rfq.Id,
                $"rfq_closed_{rfq.Id}_{supplierId}",
                cancellationToken);
        }

        return await GetRfqDetailAsync(rfq.Id, buyerCompany.Id, cancellationToken);
    }

    public async Task<RfqDetailResponse> CancelRfqAsync(Guid id, CancellationToken cancellationToken = default)
    {
        var (buyerCompany, _) = await RequireApprovedCompanyAsync(cancellationToken);

        var rfq = await _context.Rfqs
            .FirstOrDefaultAsync(r => r.Id == id, cancellationToken)
            ?? throw new NotFoundException($"RFQ {id} was not found.");

        if (rfq.BuyerCompanyId != buyerCompany.Id)
        {
            throw new ForbiddenException("You do not have permission to cancel this RFQ.");
        }

        if (rfq.Status is RfqStatus.Closed or RfqStatus.Cancelled)
        {
            throw new ConflictException($"Cannot cancel an RFQ that is already {rfq.Status}.");
        }

        rfq.Status = RfqStatus.Cancelled;
        await _context.SaveChangesAsync(cancellationToken);

        _logger.LogInformation("Cancelled RFQ {RfqNumber} ({RfqId})", rfq.RfqNumber, rfq.Id);

        // Notify suppliers who submitted offers on this RFQ
        var cancelledSupplierIds = await _context.Offers
            .AsNoTracking()
            .Where(o => o.RfqId == rfq.Id)
            .Select(o => o.SupplierCompanyId)
            .Distinct()
            .ToListAsync(cancellationToken);

        foreach (var supplierId in cancelledSupplierIds)
        {
            await _notificationService.CreateNotificationsForCompanyMembersAsync(
                supplierId,
                null,
                NotificationType.RfqCancelled,
                "RFQ Cancelled",
                $"RFQ '{rfq.Title}' ({rfq.RfqNumber}) has been cancelled by the buyer.",
                "Rfq",
                rfq.Id,
                $"rfq_cancelled_{rfq.Id}_{supplierId}",
                cancellationToken);
        }

        return await GetRfqDetailAsync(rfq.Id, buyerCompany.Id, cancellationToken);
    }


    public async Task<RfqDetailResponse> ReopenRfqAsync(Guid id, CancellationToken cancellationToken = default)
    {
        var (buyerCompany, _) = await RequireApprovedCompanyAsync(cancellationToken);
        var now = _dateTimeProvider.UtcNow;

        var rfq = await _context.Rfqs
            .FirstOrDefaultAsync(r => r.Id == id, cancellationToken)
            ?? throw new NotFoundException($"RFQ {id} was not found.");

        if (rfq.BuyerCompanyId != buyerCompany.Id)
        {
            throw new ForbiddenException("You do not have permission to reopen this RFQ.");
        }

        if (rfq.Status is not (RfqStatus.Closed or RfqStatus.NoAward))
        {
            throw new ConflictException($"Cannot reopen RFQ in {rfq.Status} status. Only Closed or NoAward RFQs can be reopened.");
        }

        rfq.Status = RfqStatus.Published;
        rfq.ClosingDateUtc = now.AddDays(_rfqSettings.EffectiveReopenDays);
        rfq.ReopenedAtUtc = now;
        rfq.ReopenedCount++;

        await _context.SaveChangesAsync(cancellationToken);

        _logger.LogInformation("Reopened RFQ {RfqNumber} ({RfqId})", rfq.RfqNumber, rfq.Id);

        return await GetRfqDetailAsync(rfq.Id, buyerCompany.Id, cancellationToken);
    }

    public async Task<RfqDetailResponse> NoAwardRfqAsync(Guid id, string? reason, CancellationToken cancellationToken = default)
    {
        var (buyerCompany, _) = await RequireApprovedCompanyAsync(cancellationToken);

        var rfq = await _context.Rfqs
            .FirstOrDefaultAsync(r => r.Id == id, cancellationToken)
            ?? throw new NotFoundException($"RFQ {id} was not found.");

        if (rfq.BuyerCompanyId != buyerCompany.Id)
        {
            throw new ForbiddenException("You do not have permission to close this RFQ with No Award.");
        }

        if (rfq.Status is not (RfqStatus.Published or RfqStatus.Closed))
        {
            throw new ConflictException($"Cannot set NoAward on an RFQ in {rfq.Status} status.");
        }

        rfq.Status = RfqStatus.NoAward;
        rfq.CancellationReason = reason?.Trim();

        await _context.SaveChangesAsync(cancellationToken);

        _logger.LogInformation("Set NoAward on RFQ {RfqNumber} ({RfqId})", rfq.RfqNumber, rfq.Id);

        return await GetRfqDetailAsync(rfq.Id, buyerCompany.Id, cancellationToken);
    }

    // -------------------------------------------------------------------------
    // Helpers
    // -------------------------------------------------------------------------

    /// <summary>
    /// Notifies suppliers when an RFQ becomes Published: the targeted supplier only, otherwise the
    /// verified suppliers picked by <see cref="IRfqSupplierRouter"/>.
    /// </summary>
    private async Task NotifySuppliersOfPublishedRfqAsync(Rfq rfq, CancellationToken cancellationToken)
    {
        // Sector gate: an RFQ in a closed sector is stored as demand but not sent to any supplier.
        if (await IsSectorClosedAsync(rfq, cancellationToken))
        {
            _logger.LogInformation("RFQ {RfqNumber} is in a closed sector: stored, not routed.", rfq.RfqNumber);
            return;
        }

        // If targeted RFQ, notify only the target company's eligible users (Owner, Admin, SalesManager)
        if (rfq.TargetSupplierCompanyId.HasValue)
        {
            var targetSupplierId = rfq.TargetSupplierCompanyId.Value;
            var targetUserIds = await _context.CompanyMembers
                .AsNoTracking()
                .Where(m => m.CompanyId == targetSupplierId && m.IsActive &&
                            (m.Role == CompanyRole.Owner || m.Role == CompanyRole.Admin || m.Role == CompanyRole.SalesManager))
                .Select(m => m.UserId)
                .Distinct()
                .ToListAsync(cancellationToken);

            foreach (var targetUserId in targetUserIds)
            {
                var idempotencyKey = $"rfq-received:{rfq.Id}:{targetUserId}";
                await _notificationService.CreateLocalizedNotificationAsync(
                    targetUserId,
                    NotificationType.RfqReceived,
                    new LocalizedText("notif.rfqTargeted", new Dictionary<string, string> { ["title"] = rfq.Title, ["number"] = rfq.RfqNumber }),
                    "Rfq",
                    rfq.Id,
                    idempotencyKey,
                    cancellationToken);
            }
        }
        else
        {
            // Only verified suppliers matching the RFQ's category, then its sector (capped by config).
            var eligibleSupplierIds = await _supplierRouter.SelectSuppliersAsync(rfq.Id, cancellationToken);

            foreach (var supplierId in eligibleSupplierIds)
            {
                await _notificationService.CreateLocalizedNotificationsForCompanyMembersAsync(
                    supplierId,
                    [CompanyRole.Owner, CompanyRole.Admin, CompanyRole.SalesManager],
                    NotificationType.RfqPublished,
                    new LocalizedText("notif.rfqPublished", new Dictionary<string, string> { ["title"] = rfq.Title, ["number"] = rfq.RfqNumber }),
                    "Rfq",
                    rfq.Id,
                    $"rfq_published_{rfq.Id}_{supplierId}",
                    cancellationToken);
            }
        }
    }

    /// <summary>True when none of the RFQ's categories (items + target) belongs to an open sector.</summary>
    private Task<bool> IsSectorClosedAsync(Rfq rfq, CancellationToken cancellationToken)
    {
        var ids = rfq.Items.Select(i => i.CategoryId).ToList();
        if (rfq.TargetCategoryId.HasValue) ids.Add(rfq.TargetCategoryId.Value);
        return IsSectorClosedAsync(ids, cancellationToken);
    }

    private async Task<bool> IsSectorClosedAsync(IEnumerable<Guid> ids, CancellationToken cancellationToken)
    {
        var closed = await SectorGate.ClosedCategoryIdsAsync(_context, cancellationToken);
        return closed.Count > 0 && SectorGate.IsRfqInClosedSector(ids, closed);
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

    private async Task<RfqItem> BuildRfqItemAsync(
        CreateRfqItemRequest req,
        int lineNumber,
        CancellationToken cancellationToken)
    {
        var category = await _context.MaterialCategories
            .FirstOrDefaultAsync(c => c.Id == req.CategoryId && c.IsActive && !c.IsArchived, cancellationToken)
            ?? throw new NotFoundException($"Active category {req.CategoryId} was not found.");

        Material? material = null;
        if (req.MaterialId.HasValue)
        {
            material = await _context.Materials
                .Include(m => m.DefaultUnit)
                .FirstOrDefaultAsync(m => m.Id == req.MaterialId.Value && m.IsActive && !m.IsArchived, cancellationToken)
                ?? throw new NotFoundException($"Active material {req.MaterialId.Value} was not found.");
        }

        UnitOfMeasure? unit = null;
        if (req.UnitOfMeasureId.HasValue)
        {
            unit = await _context.UnitsOfMeasure
                .FirstOrDefaultAsync(u => u.Id == req.UnitOfMeasureId.Value && u.IsActive, cancellationToken)
                ?? throw new NotFoundException($"Active unit of measure {req.UnitOfMeasureId.Value} was not found.");
        }
        else if (material?.DefaultUnit != null)
        {
            unit = material.DefaultUnit;
        }

        var specValuesJson = await SpecTemplates.ValidateAsync(_context, category.Id, req.SpecValues, cancellationToken);
        // The sector template's quantity unit is what the buyer chose: it wins over the general dropdown.
        var templateUnitCode = SpecTemplates.UnitFromSpecValues(specValuesJson)?.Code;
        if (templateUnitCode != null)
        {
            unit = await _context.UnitsOfMeasure
                .FirstOrDefaultAsync(u => u.Code == templateUnitCode && u.IsActive, cancellationToken) ?? unit;
        }

        return new RfqItem
        {
            CategoryId = category.Id,
            MaterialId = material?.Id,
            MaterialName = req.MaterialName.Trim(),
            Specifications = req.Specifications?.Trim() ?? string.Empty,
            Quantity = req.Quantity,
            Unit = MaterialUnit.MetricTon, // Backwards compatible fallback
            UnitOfMeasureId = unit?.Id,
            TargetPricePerUnit = req.TargetPricePerUnit,
            Notes = req.Notes?.Trim(),
            SpecValuesJson = specValuesJson,
            LineNumber = lineNumber
        };
    }

    private async Task<RfqItem> BuildRfqItemAsync(
        UpdateRfqItemRequest req,
        int lineNumber,
        CancellationToken cancellationToken)
    {
        var category = await _context.MaterialCategories
            .FirstOrDefaultAsync(c => c.Id == req.CategoryId && c.IsActive && !c.IsArchived, cancellationToken)
            ?? throw new NotFoundException($"Active category {req.CategoryId} was not found.");

        Material? material = null;
        if (req.MaterialId.HasValue)
        {
            material = await _context.Materials
                .Include(m => m.DefaultUnit)
                .FirstOrDefaultAsync(m => m.Id == req.MaterialId.Value && m.IsActive && !m.IsArchived, cancellationToken)
                ?? throw new NotFoundException($"Active material {req.MaterialId.Value} was not found.");
        }

        UnitOfMeasure? unit = null;
        if (req.UnitOfMeasureId.HasValue)
        {
            unit = await _context.UnitsOfMeasure
                .FirstOrDefaultAsync(u => u.Id == req.UnitOfMeasureId.Value && u.IsActive, cancellationToken)
                ?? throw new NotFoundException($"Active unit of measure {req.UnitOfMeasureId.Value} was not found.");
        }
        else if (material?.DefaultUnit != null)
        {
            unit = material.DefaultUnit;
        }

        var specValuesJson = await SpecTemplates.ValidateAsync(_context, category.Id, req.SpecValues, cancellationToken);
        // The sector template's quantity unit is what the buyer chose: it wins over the general dropdown.
        var templateUnitCode = SpecTemplates.UnitFromSpecValues(specValuesJson)?.Code;
        if (templateUnitCode != null)
        {
            unit = await _context.UnitsOfMeasure
                .FirstOrDefaultAsync(u => u.Code == templateUnitCode && u.IsActive, cancellationToken) ?? unit;
        }

        return new RfqItem
        {
            CategoryId = category.Id,
            MaterialId = material?.Id,
            MaterialName = req.MaterialName.Trim(),
            Specifications = req.Specifications?.Trim() ?? string.Empty,
            Quantity = req.Quantity,
            Unit = MaterialUnit.MetricTon,
            UnitOfMeasureId = unit?.Id,
            TargetPricePerUnit = req.TargetPricePerUnit,
            Notes = req.Notes?.Trim(),
            SpecValuesJson = specValuesJson,
            LineNumber = lineNumber
        };
    }

    private async Task<RfqDetailResponse> GetRfqDetailAsync(
        Guid rfqId,
        Guid callerCompanyId,
        CancellationToken cancellationToken)
    {
        var rfq = await _context.Rfqs
            .AsNoTracking()
            .Include(r => r.BuyerCompany)
            .Include(r => r.TargetSupplierCompany)
            .Include(r => r.TargetCategory)
            .Include(r => r.Items)
                .ThenInclude(i => i.Category)
            .Include(r => r.Items)
                .ThenInclude(i => i.Material)
            .Include(r => r.Items)
                .ThenInclude(i => i.UnitOfMeasure)
            .FirstAsync(r => r.Id == rfqId, cancellationToken);

        var activeOffers = await _context.Offers
            .AsNoTracking()
            .Where(o => o.RfqId == rfqId && (o.Status == OfferStatus.Submitted || o.Status == OfferStatus.UnderReview))
            .ToListAsync(cancellationToken);

        decimal? lowestAmount = activeOffers.Count > 0 ? activeOffers.Min(o => o.TotalAmount) : null;
        int activeOffersCount = activeOffers.Count;

        var isOwner = rfq.BuyerCompanyId == callerCompanyId;
        var specFields = await SpecTemplates.FieldsByCategoryAsync(_context, rfq.Items.Select(i => i.CategoryId), cancellationToken);
        return MapToDetailResponse(rfq, isOwner, lowestAmount, activeOffersCount, canSeeBuyerContact: isOwner, specFields: specFields,
            sectorClosed: await IsSectorClosedAsync(rfq, cancellationToken));
    }

    private static string GenerateRfqNumber(DateTimeOffset date)
    {
        var prefix = date.ToString("yyyyMM");
        var randomSuffix = Guid.NewGuid().ToString("N")[..6].ToUpperInvariant();
        return $"RFQ-{prefix}-{randomSuffix}";
    }

    private static RfqDetailResponse MapToDetailResponse(
        Rfq rfq,
        bool isOwner,
        decimal? lowestActiveOfferAmount = null,
        int activeOffersCount = 0,
        bool canSeeBuyerContact = false,
        bool sectorClosed = false,
        IReadOnlyDictionary<Guid, IReadOnlyList<SpecField>>? specFields = null)
    {
        var items = rfq.Items
            .OrderBy(i => i.LineNumber)
            .Select(i => new RfqItemResponse(
                i.Id,
                i.LineNumber,
                i.CategoryId,
                i.Category?.NameAr ?? string.Empty,
                i.Category?.NameEn ?? string.Empty,
                i.MaterialId,
                i.Material?.Code,
                i.MaterialName,
                i.Specifications,
                i.Quantity,
                i.UnitOfMeasureId,
                i.UnitOfMeasure?.Code ?? SpecTemplates.UnitFromSpecValues(i.SpecValuesJson)?.Code ?? string.Empty,
                i.UnitOfMeasure?.NameAr ?? SpecTemplates.UnitFromSpecValues(i.SpecValuesJson)?.NameAr ?? string.Empty,
                i.UnitOfMeasure?.NameEn ?? SpecTemplates.UnitFromSpecValues(i.SpecValuesJson)?.NameEn ?? string.Empty,
                i.TargetPricePerUnit,
                i.Notes,
                SpecTemplates.ParseValues(i.SpecValuesJson),
                SpecTemplates.Display(i.SpecValuesJson, specFields != null && specFields.TryGetValue(i.CategoryId, out var sf) ? sf : null)))
            .ToList();

        // Privacy protection: Buyer legal details are never exposed to other companies
        var companyName = isOwner
            ? (string.IsNullOrWhiteSpace(rfq.BuyerCompany?.TradeName) ? rfq.BuyerCompany?.LegalName ?? string.Empty : rfq.BuyerCompany.TradeName)
            : (rfq.BuyerCompany?.TradeName ?? "Verified Buyer");

        return new RfqDetailResponse(
            rfq.Id,
            rfq.RfqNumber,
            rfq.BuyerCompanyId,
            companyName,
            rfq.BuyerCompany?.Governorate ?? rfq.DeliveryGovernorate,
            rfq.BuyerCompany?.City ?? rfq.DeliveryCity,
            rfq.Title,
            rfq.Description,
            rfq.Status.ToString(),
            rfq.TargetCategoryId,
            rfq.TargetCategory?.NameAr,
            rfq.TargetCategory?.NameEn,
            rfq.DeliveryGovernorate,
            rfq.DeliveryCity,
            canSeeBuyerContact ? rfq.DeliveryAddress : string.Empty,
            rfq.RequiredDeliveryDateUtc,
            rfq.ClosingDateUtc,
            rfq.PublishedAtUtc,
            rfq.TargetBudget,
            rfq.Currency,
            rfq.Notes,
            rfq.CreatedAtUtc,
            isOwner,
            items,
            lowestActiveOfferAmount,
            activeOffersCount,
            rfq.AwardedOfferId,
            rfq.AwardRationale,
            rfq.TargetSupplierCompanyId,
            rfq.TargetSupplierCompany?.TradeName ?? rfq.TargetSupplierCompany?.LegalName,
            OrderStatusTransitions.ForRfq(rfq.Status == RfqStatus.Published, activeOffersCount)?.ToString(),
            sectorClosed,
            RfqDisplayStatus.Of(rfq));
    }

    private static RfqSummaryResponse MapToSummaryResponse(Rfq rfq)
    {
        var companyName = !string.IsNullOrWhiteSpace(rfq.BuyerCompany?.TradeName)
            ? rfq.BuyerCompany.TradeName
            : "Verified Buyer";

        return new RfqSummaryResponse(
            rfq.Id,
            rfq.RfqNumber,
            rfq.BuyerCompanyId,
            companyName,
            rfq.BuyerCompany?.Governorate ?? rfq.DeliveryGovernorate,
            rfq.BuyerCompany?.City ?? rfq.DeliveryCity,
            rfq.Title,
            rfq.Status.ToString(),
            rfq.TargetCategoryId,
            rfq.TargetCategory?.NameAr,
            rfq.TargetCategory?.NameEn,
            rfq.DeliveryGovernorate,
            rfq.DeliveryCity,
            rfq.Items.Count,
            rfq.ClosingDateUtc,
            rfq.PublishedAtUtc,
            rfq.CreatedAtUtc,
            rfq.TargetSupplierCompanyId,
            RfqDisplayStatus.Of(rfq));
    }
}
