using System.Text.Json;
using DealZone.Application.Common.Exceptions;
using DealZone.Application.Common.Interfaces;
using DealZone.Application.Common.Models;
using DealZone.Application.Deals.DTOs;
using DealZone.Application.Offers.DTOs;
using DealZone.Domain.Companies;
using DealZone.Domain.Deals;
using DealZone.Domain.Exceptions;
using DealZone.Domain.Notifications;
using DealZone.Domain.Offers;
using DealZone.Domain.Rfqs;
using DealZone.Application.Offers.Validators;
using DealZone.Domain.Geography;
using DealZone.Infrastructure.Options;
using DealZone.Infrastructure.Persistence;
using Microsoft.Extensions.Options;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging;

namespace DealZone.Infrastructure.Services;

public class OfferService : IOfferService
{
    private readonly DealZoneDbContext _context;
    private readonly ICurrentUser _currentUser;
    private readonly INotificationService _notificationService;
    private readonly IEmailService _emailService;
    private readonly IDateTimeProvider _dateTimeProvider;
    private readonly ILogger<OfferService> _logger;
    private readonly PaymentSettings _payments;

    private readonly PlatformSettings _platform;

    public OfferService(
        DealZoneDbContext context,
        ICurrentUser currentUser,
        INotificationService notificationService,
        IEmailService emailService,
        IDateTimeProvider dateTimeProvider,
        ILogger<OfferService> logger,
        IOptions<PaymentSettings>? paymentSettings = null,
        IOptions<PlatformSettings>? platform = null)
    {
        _platform = platform?.Value ?? new PlatformSettings();
        _payments = paymentSettings?.Value ?? new PaymentSettings();
        _context = context;
        _currentUser = currentUser;
        _notificationService = notificationService;
        _emailService = emailService;
        _dateTimeProvider = dateTimeProvider;
        _logger = logger;
    }

    // -------------------------------------------------------------------------
    // 1. Submit Offer
    // -------------------------------------------------------------------------

    public async Task<OfferDetailResponse> SubmitOfferAsync(
        Guid rfqId,
        CreateOfferRequest request,
        CancellationToken cancellationToken = default)
    {
        var (supplierCompany, member) = await RequireSupplierMemberAsync(cancellationToken);
        var now = _dateTimeProvider.UtcNow;

        if (request.ValidityDateUtc <= now)
        {
            throw new ValidationException(nameof(request.ValidityDateUtc), "Offer validity date must be in the future.").WithCode(ErrorCodes.OfferValidityPast);
        }

        var rfq = await _context.Rfqs
            .Include(r => r.Items)
            .Include(r => r.BuyerCompany)
            .FirstOrDefaultAsync(r => r.Id == rfqId && !r.IsDeleted, cancellationToken)
            ?? throw new NotFoundException($"RFQ with ID '{rfqId}' was not found.");

        if (rfq.IsWaitingForSector)
        {
            // Demand stored while its sector was closed: not open for quotes until the buyer confirms it.
            throw new NotFoundException($"RFQ with ID '{rfqId}' was not found.");
        }

        if (rfq.Status != RfqStatus.Published)
        {
            throw new ConflictException($"Cannot submit an offer to an RFQ with status '{rfq.Status}'. The RFQ must be Published.");
        }

        if (rfq.ClosingDateUtc <= now)
        {
            throw new ConflictException("Cannot submit an offer to an RFQ whose closing date has passed.");
        }

        if (rfq.BuyerCompanyId == supplierCompany.Id)
        {
            throw new ConflictException("A company cannot submit an offer to its own RFQ.");
        }

        if (rfq.TargetSupplierCompanyId.HasValue && rfq.TargetSupplierCompanyId.Value != supplierCompany.Id)
        {
            throw new NotFoundException($"RFQ with ID '{rfqId}' was not found.");
        }

        // Only one active submitted offer per supplier per RFQ
        var hasActiveOffer = await _context.Offers
            .AnyAsync(o => o.RfqId == rfq.Id &&
                           o.SupplierCompanyId == supplierCompany.Id &&
                           (o.Status == OfferStatus.Submitted || o.Status == OfferStatus.UnderReview),
                      cancellationToken);

        if (hasActiveOffer)
        {
            throw new ConflictException("Your company already has an active offer for this RFQ. Use the revision endpoint to submit updates.");
        }

        ValidateOfferItems(request.Items, rfq.Items);
        var alternatives = await CleanAlternativesAsync(request.Items, rfq.Items, cancellationToken);

        var totalAmount = request.Items.Sum(i => i.UnitPrice * i.OfferedQuantity);
        var offerNumber = GenerateOfferNumber(now);

        var offer = new Offer
        {
            RfqId = rfq.Id,
            SupplierCompanyId = supplierCompany.Id,
            OfferNumber = offerNumber,
            RevisionNumber = 1,
            Status = OfferStatus.Submitted,
            TotalAmount = totalAmount,
            Currency = _platform.CurrencyOr(request.Currency),
            ValidityDateUtc = request.ValidityDateUtc,
            DeliveryLeadTimeDays = request.DeliveryLeadTimeDays,
            ShippingIncluded = request.ShippingIncluded,
            PaymentTerms = request.PaymentTerms?.Trim() ?? string.Empty,
            Notes = request.Notes?.Trim(),
            SubmittedAtUtc = now
        };
        await ApplyQuoteTermsAsync(offer, request.DepositPercent, request.DeliveryScope, request.DeliveryGovernorateCodes, request.DeliveryCost, request.BalanceDueDays, cancellationToken);

        foreach (var itemReq in request.Items)
        {
            var rfqItem = rfq.Items.First(i => i.Id == itemReq.RfqItemId);
            offer.Items.Add(new OfferItem
            {
                RfqItemId = itemReq.RfqItemId,
                UnitPrice = itemReq.UnitPrice,
                OfferedQuantity = itemReq.OfferedQuantity,
                TotalPrice = itemReq.UnitPrice * itemReq.OfferedQuantity,
                MaterialSpecifications = string.IsNullOrWhiteSpace(itemReq.MaterialSpecifications)
                    ? rfqItem.Specifications
                    : itemReq.MaterialSpecifications.Trim(),
                Notes = itemReq.Notes?.Trim(),
                IsAlternative = itemReq.IsAlternative,
                AlternativeSpecValuesJson = alternatives[itemReq.RfqItemId]
            });
        }

        _context.Offers.Add(offer);
        await _context.SaveChangesAsync(cancellationToken);

        _logger.LogInformation("Offer {OfferNumber} submitted for RFQ {RfqNumber} by Supplier {SupplierId}",
            offer.OfferNumber, rfq.RfqNumber, supplierCompany.Id);

        await _notificationService.CreateNotificationsForCompanyMembersAsync(
            rfq.BuyerCompanyId,
            [CompanyRole.Owner, CompanyRole.Admin, CompanyRole.ProcurementManager],
            NotificationType.OfferSubmitted,
            "New Offer Received",
            $"Supplier '{supplierCompany.LegalName}' submitted offer {offer.OfferNumber} for RFQ {rfq.RfqNumber}.",
            "Offer",
            offer.Id,
            $"offer_submitted_{offer.Id}",
            cancellationToken);

        return await GetOfferDetailAsync(offer.Id, supplierCompany.Id, cancellationToken);
    }

    // -------------------------------------------------------------------------
    // 2. Get My Offers For RFQ
    // -------------------------------------------------------------------------

    public async Task<IReadOnlyList<OfferSummaryResponse>> GetMyOffersForRfqAsync(
        Guid rfqId,
        CancellationToken cancellationToken = default)
    {
        var (supplierCompany, _) = await RequireApprovedCompanyAsync(cancellationToken);

        var offers = await _context.Offers
            .AsNoTracking()
            .Include(o => o.Rfq)
            .Include(o => o.SupplierCompany)
            .Include(o => o.Items)
            .Where(o => o.RfqId == rfqId && o.SupplierCompanyId == supplierCompany.Id)
            .OrderByDescending(o => o.RevisionNumber)
            .ToListAsync(cancellationToken);

        return offers.Select(MapToSummaryResponse).ToList();
    }

    // -------------------------------------------------------------------------
    // 3. Get Offer By ID
    // -------------------------------------------------------------------------

    public async Task<OfferDetailResponse> GetOfferByIdAsync(
        Guid offerId,
        CancellationToken cancellationToken = default)
    {
        var (company, _) = await RequireApprovedCompanyAsync(cancellationToken);
        return await GetOfferDetailAsync(offerId, company.Id, cancellationToken);
    }

    // -------------------------------------------------------------------------
    // 4. Get My Offers (Paged)
    // -------------------------------------------------------------------------

    public async Task<PagedResult<OfferSummaryResponse>> GetMyOffersAsync(
        OfferFilter filter,
        CancellationToken cancellationToken = default)
    {
        var (supplierCompany, _) = await RequireApprovedCompanyAsync(cancellationToken);

        var query = _context.Offers
            .AsNoTracking()
            .Include(o => o.Rfq)
            .Include(o => o.SupplierCompany)
            .Include(o => o.Items)
            .Where(o => o.SupplierCompanyId == supplierCompany.Id);

        if (filter.RfqId.HasValue)
        {
            query = query.Where(o => o.RfqId == filter.RfqId.Value);
        }

        if (!string.IsNullOrWhiteSpace(filter.Status))
        {
            if (!Enum.TryParse<OfferStatus>(filter.Status, true, out var status))
            {
                throw new ValidationException(nameof(filter.Status), $"Invalid offer status '{filter.Status}'.");
            }
            query = query.Where(o => o.Status == status);
        }

        var totalCount = await query.CountAsync(cancellationToken);

        query = filter.SortBy?.ToLowerInvariant() switch
        {
            "amount" => filter.SortDescending ? query.OrderByDescending(o => o.TotalAmount) : query.OrderBy(o => o.TotalAmount),
            "validity" => filter.SortDescending ? query.OrderByDescending(o => o.ValidityDateUtc) : query.OrderBy(o => o.ValidityDateUtc),
            _ => filter.SortDescending ? query.OrderByDescending(o => o.SubmittedAtUtc) : query.OrderBy(o => o.SubmittedAtUtc)
        };

        var pageNumber = Math.Max(1, filter.PageNumber);
        var pageSize = Math.Clamp(filter.PageSize, 1, 100);

        var items = await query
            .Skip((pageNumber - 1) * pageSize)
            .Take(pageSize)
            .ToListAsync(cancellationToken);

        return PagedResult<OfferSummaryResponse>.Create(
            items.Select(MapToSummaryResponse).ToList(),
            pageNumber,
            pageSize,
            totalCount);
    }

    /// <summary>
    /// List all offers received across RFQs published by the current authenticated buyer company.
    /// </summary>
    public async Task<PagedResult<OfferSummaryResponse>> GetReceivedOffersAsync(
        OfferFilter filter,
        CancellationToken cancellationToken = default)
    {
        var (buyerCompany, _) = await RequireApprovedCompanyAsync(cancellationToken);

        var query = _context.Offers
            .AsNoTracking()
            .Include(o => o.Rfq)
            .Include(o => o.SupplierCompany)
            .Include(o => o.Items)
            .Where(o => o.Rfq != null && o.Rfq.BuyerCompanyId == buyerCompany.Id && !o.Rfq.IsDeleted);

        if (filter.RfqId.HasValue)
        {
            query = query.Where(o => o.RfqId == filter.RfqId.Value);
        }

        if (!string.IsNullOrWhiteSpace(filter.Status))
        {
            if (!Enum.TryParse<OfferStatus>(filter.Status, true, out var status))
            {
                throw new ValidationException(nameof(filter.Status), $"Invalid offer status '{filter.Status}'.");
            }
            query = query.Where(o => o.Status == status);
        }

        var totalCount = await query.CountAsync(cancellationToken);

        query = filter.SortBy?.ToLowerInvariant() switch
        {
            "amount" => filter.SortDescending ? query.OrderByDescending(o => o.TotalAmount) : query.OrderBy(o => o.TotalAmount),
            "validity" => filter.SortDescending ? query.OrderByDescending(o => o.ValidityDateUtc) : query.OrderBy(o => o.ValidityDateUtc),
            _ => filter.SortDescending ? query.OrderByDescending(o => o.SubmittedAtUtc) : query.OrderBy(o => o.SubmittedAtUtc)
        };

        var pageNumber = Math.Max(1, filter.PageNumber);
        var pageSize = Math.Clamp(filter.PageSize, 1, 100);

        var items = await query
            .Skip((pageNumber - 1) * pageSize)
            .Take(pageSize)
            .ToListAsync(cancellationToken);

        return PagedResult<OfferSummaryResponse>.Create(
            items.Select(MapToSummaryResponse).ToList(),
            pageNumber,
            pageSize,
            totalCount);
    }

    // -------------------------------------------------------------------------
    // 5. Revise Offer
    // -------------------------------------------------------------------------

    public async Task<OfferDetailResponse> ReviseOfferAsync(
        Guid offerId,
        ReviseOfferRequest request,
        CancellationToken cancellationToken = default)
    {
        var (supplierCompany, member) = await RequireSupplierMemberAsync(cancellationToken);
        var now = _dateTimeProvider.UtcNow;

        if (request.ValidityDateUtc <= now)
        {
            throw new ValidationException(nameof(request.ValidityDateUtc), "Offer validity date must be in the future.").WithCode(ErrorCodes.OfferValidityPast);
        }

        var offer = await _context.Offers
            .Include(o => o.Rfq)
                .ThenInclude(r => r!.Items)
            .Include(o => o.Items)
            .FirstOrDefaultAsync(o => o.Id == offerId, cancellationToken)
            ?? throw new NotFoundException($"Offer with ID '{offerId}' was not found.");

        if (offer.SupplierCompanyId != supplierCompany.Id)
        {
            throw new ForbiddenException("You are not authorized to revise another company's offer.");
        }

        if (offer.Status != OfferStatus.Submitted && offer.Status != OfferStatus.UnderReview)
        {
            throw new ConflictException($"Cannot revise offer in '{offer.Status}' status. Revisions are only permitted for Submitted or UnderReview offers.");
        }

        var rfq = offer.Rfq
            ?? throw new NotFoundException($"Associated RFQ '{offer.RfqId}' was not found.");

        if (rfq.Status != RfqStatus.Published || rfq.ClosingDateUtc <= now)
        {
            throw new ConflictException("Cannot revise offer because the RFQ is no longer open.");
        }

        ValidateOfferItems(request.Items, rfq.Items);
        var alternatives = await CleanAlternativesAsync(request.Items, rfq.Items, cancellationToken);

        var rootOfferId = offer.OriginalOfferId ?? offer.Id;

        // Query the current maximum revision number for this offer lineage
        var maxRevision = await _context.Offers
            .Where(o => o.RfqId == rfq.Id && (o.Id == rootOfferId || o.OriginalOfferId == rootOfferId))
            .MaxAsync(o => o.RevisionNumber, cancellationToken);

        var nextRevNum = maxRevision + 1;

        // Retrieve root offer number for standard suffixing
        var rootOffer = offer.OriginalOfferId.HasValue
            ? await _context.Offers.FirstOrDefaultAsync(o => o.Id == rootOfferId, cancellationToken)
            : offer;

        var rootNumber = rootOffer?.OfferNumber ?? offer.OfferNumber;
        // Strip previous -R suffix if present to avoid compound -R2-R3
        var dashRIndex = rootNumber.IndexOf("-R", StringComparison.Ordinal);
        if (dashRIndex > 0)
        {
            rootNumber = rootNumber[..dashRIndex];
        }

        var newOfferNumber = $"{rootNumber}-R{nextRevNum}";
        var totalAmount = request.Items.Sum(i => i.UnitPrice * i.OfferedQuantity);

        if (totalAmount >= offer.TotalAmount)
        {
            throw new ValidationException(nameof(request.Items), $"Revised offer total amount ({totalAmount:N2} {offer.Currency}) must be strictly lower than your previous revision ({offer.TotalAmount:N2} {offer.Currency}) to remain competitive.").WithCode(ErrorCodes.OfferRevisionNotLower);
        }

        // Supersede previous offer
        offer.Status = OfferStatus.Superseded;

        var newRevision = new Offer
        {
            RfqId = rfq.Id,
            SupplierCompanyId = supplierCompany.Id,
            OriginalOfferId = rootOfferId,
            OfferNumber = newOfferNumber,
            RevisionNumber = nextRevNum,
            Status = OfferStatus.Submitted,
            TotalAmount = totalAmount,
            Currency = _platform.CurrencyOr(request.Currency),
            ValidityDateUtc = request.ValidityDateUtc,
            DeliveryLeadTimeDays = request.DeliveryLeadTimeDays,
            ShippingIncluded = request.ShippingIncluded,
            PaymentTerms = request.PaymentTerms?.Trim() ?? string.Empty,
            Notes = request.Notes?.Trim(),
            ChangeSummary = request.ChangeSummary?.Trim(),
            SubmittedAtUtc = now
        };
        await ApplyQuoteTermsAsync(newRevision, request.DepositPercent, request.DeliveryScope, request.DeliveryGovernorateCodes, request.DeliveryCost, request.BalanceDueDays, cancellationToken);

        foreach (var itemReq in request.Items)
        {
            var rfqItem = rfq.Items.First(i => i.Id == itemReq.RfqItemId);
            newRevision.Items.Add(new OfferItem
            {
                RfqItemId = itemReq.RfqItemId,
                UnitPrice = itemReq.UnitPrice,
                OfferedQuantity = itemReq.OfferedQuantity,
                TotalPrice = itemReq.UnitPrice * itemReq.OfferedQuantity,
                MaterialSpecifications = string.IsNullOrWhiteSpace(itemReq.MaterialSpecifications)
                    ? rfqItem.Specifications
                    : itemReq.MaterialSpecifications.Trim(),
                Notes = itemReq.Notes?.Trim(),
                IsAlternative = itemReq.IsAlternative,
                AlternativeSpecValuesJson = alternatives[itemReq.RfqItemId]
            });
        }

        _context.Offers.Add(newRevision);

        // Optional sample photos stay with the new revision (both rows point at the same stored file).
        var carriedPhotos = await _context.OfferAttachments.AsNoTracking().Where(a => a.OfferId == offer.Id).ToListAsync(cancellationToken);
        foreach (var photo in carriedPhotos)
            _context.OfferAttachments.Add(new OfferAttachment
            {
                OfferId = newRevision.Id, StorageKey = photo.StorageKey, ContentType = photo.ContentType,
                SizeBytes = photo.SizeBytes, SortOrder = photo.SortOrder,
            });

        await _context.SaveChangesAsync(cancellationToken);

        _logger.LogInformation("Offer revision {OfferNumber} (rev {RevNum}) submitted by Supplier {SupplierId}",
            newRevision.OfferNumber, nextRevNum, supplierCompany.Id);

        await _notificationService.CreateNotificationsForCompanyMembersAsync(
            rfq.BuyerCompanyId,
            [CompanyRole.Owner, CompanyRole.Admin, CompanyRole.ProcurementManager],
            NotificationType.OfferRevisionSubmitted,
            "Offer Revision Received",
            $"Supplier '{supplierCompany.LegalName}' submitted revision {nextRevNum} ({newRevision.OfferNumber}) for RFQ {rfq.RfqNumber}.",
            "Offer",
            newRevision.Id,
            $"offer_revised_{newRevision.Id}",
            cancellationToken);

        return await GetOfferDetailAsync(newRevision.Id, supplierCompany.Id, cancellationToken);
    }

    // -------------------------------------------------------------------------
    // 6. Get Offer Revisions Lineage
    // -------------------------------------------------------------------------

    public async Task<IReadOnlyList<OfferRevisionSummaryResponse>> GetOfferRevisionsAsync(
        Guid offerId,
        CancellationToken cancellationToken = default)
    {
        var (company, _) = await RequireApprovedCompanyAsync(cancellationToken);

        var offer = await _context.Offers
            .Include(o => o.Rfq)
            .FirstOrDefaultAsync(o => o.Id == offerId, cancellationToken)
            ?? throw new NotFoundException($"Offer with ID '{offerId}' was not found.");

        var isSupplier = offer.SupplierCompanyId == company.Id;
        var isBuyer = offer.Rfq?.BuyerCompanyId == company.Id;

        if (!isSupplier && !isBuyer)
        {
            throw new NotFoundException($"Offer with ID '{offerId}' was not found.");
        }

        var rootId = offer.OriginalOfferId ?? offer.Id;

        var revisions = await _context.Offers
            .AsNoTracking()
            .Where(o => o.Id == rootId || o.OriginalOfferId == rootId)
            .OrderBy(o => o.RevisionNumber)
            .Select(o => new OfferRevisionSummaryResponse(
                o.Id,
                o.OfferNumber,
                o.RevisionNumber,
                o.Status.ToString(),
                o.TotalAmount,
                o.Currency,
                o.ValidityDateUtc,
                o.DeliveryLeadTimeDays,
                o.ShippingIncluded,
                o.PaymentTerms,
                o.ChangeSummary,
                o.SubmittedAtUtc))
            .ToListAsync(cancellationToken);

        return revisions;
    }

    // -------------------------------------------------------------------------
    // 7. Get Offers For RFQ (Buyer View)
    // -------------------------------------------------------------------------

    public async Task<IReadOnlyList<OfferDetailResponse>> GetOffersForRfqAsync(
        Guid rfqId,
        CancellationToken cancellationToken = default)
    {
        var (buyerCompany, _) = await RequireApprovedCompanyAsync(cancellationToken);

        var rfq = await _context.Rfqs
            .AsNoTracking()
            .FirstOrDefaultAsync(r => r.Id == rfqId && !r.IsDeleted, cancellationToken)
            ?? throw new NotFoundException($"RFQ with ID '{rfqId}' was not found.");

        if (rfq.BuyerCompanyId != buyerCompany.Id)
        {
            throw new ForbiddenException("Only the owning buyer company is authorized to view received offers.");
        }

        var offers = await _context.Offers
            .AsNoTracking()
            .Include(o => o.Rfq)
            .Include(o => o.SupplierCompany)
            .Include(o => o.Items)
                .ThenInclude(i => i.RfqItem)
            .Where(o => o.RfqId == rfqId && o.Status != OfferStatus.Superseded)
            .OrderBy(o => o.TotalAmount + (o.DeliveryCost ?? 0))
            .ToListAsync(cancellationToken);

        // Comparison screen: terms + what the buyer may know about each supplier (no contact data).
        return await EnrichAsync(offers, o => MapToDetailResponse(o, isSupplierOwner: false), withSupplier: true, cancellationToken);
    }

    // -------------------------------------------------------------------------
    // 8. Accept Offer
    // -------------------------------------------------------------------------

    public async Task<OfferDetailResponse> AcceptOfferAsync(
        Guid offerId,
        AcceptOfferRequest request,
        CancellationToken cancellationToken = default)
    {
        var (buyerCompany, member) = await RequireBuyerMemberAsync(cancellationToken);
        var now = _dateTimeProvider.UtcNow;
        var userId = _currentUser.Id;

        var offer = await _context.Offers
            .Include(o => o.Rfq)
            .Include(o => o.SupplierCompany)
                .ThenInclude(c => c!.PrimaryContactUser)
            .Include(o => o.Items)
                .ThenInclude(i => i.RfqItem)
            .FirstOrDefaultAsync(o => o.Id == offerId, cancellationToken)
            ?? throw new NotFoundException($"Offer with ID '{offerId}' was not found.");

        var rfq = offer.Rfq
            ?? throw new NotFoundException($"Associated RFQ '{offer.RfqId}' was not found.");

        if (rfq.BuyerCompanyId != buyerCompany.Id)
        {
            throw new ForbiddenException("Only the owning buyer company can accept offers for this RFQ.");
        }

        if (offer.SupplierCompanyId == buyerCompany.Id)
        {
            throw new ConflictException("A company cannot accept an offer from itself.");
        }

        if (rfq.Status != RfqStatus.Published || rfq.ClosingDateUtc <= now)
        {
            throw new ConflictException("Cannot accept an offer because the RFQ is closed, cancelled, or expired.");
        }

        if (offer.Status != OfferStatus.Submitted && offer.Status != OfferStatus.UnderReview)
        {
            throw new ConflictException($"Cannot accept offer in '{offer.Status}' status. Only Submitted or UnderReview offers can be accepted.");
        }

        // Sector gate: a NEW deal cannot start in a closed sector. Deals already confirmed are never touched by the gate.
        var rfqCategoryIds = await _context.RfqItems.Where(i => i.RfqId == rfq.Id).Select(i => i.CategoryId).ToListAsync(cancellationToken);
        if (rfq.TargetCategoryId.HasValue) rfqCategoryIds.Add(rfq.TargetCategoryId.Value);
        if (SectorGate.IsRfqInClosedSector(rfqCategoryIds, await SectorGate.ClosedCategoryIdsAsync(_context, cancellationToken)))
            throw new ConflictException("This sector is closed, so a new deal cannot be started.").WithCode(ErrorCodes.SectorClosed);

        if (offer.ValidityDateUtc <= now)
        {
            offer.Status = OfferStatus.Expired;
            await _context.SaveChangesAsync(cancellationToken);
            throw new ConflictException("Cannot accept this offer because its validity period has expired.");
        }

        // Concurrency safeguard: ensure no offer for this RFQ is already accepted
        var alreadyAccepted = await _context.Offers
            .AnyAsync(o => o.RfqId == rfq.Id && o.Status == OfferStatus.Accepted, cancellationToken);

        if (alreadyAccepted)
        {
            throw new ConflictException("Another offer has already been accepted for this RFQ.");
        }

        // Concurrency safeguard: ensure no deal already exists for this offer or RFQ
        var dealExists = await _context.Deals
            .AnyAsync(d => d.OfferId == offer.Id || d.RfqId == rfq.Id, cancellationToken);

        if (dealExists)
        {
            throw new ConflictException("A Deal has already been created for this RFQ or offer.");
        }

        // Accept chosen offer
        offer.Status = OfferStatus.Accepted;
        offer.AcceptedAtUtc = now;
        offer.AcceptedByUserId = userId;

        // Reject competing offers atomically
        var competingOffers = await _context.Offers
            .Include(o => o.SupplierCompany)
                .ThenInclude(c => c!.PrimaryContactUser)
            .Where(o => o.RfqId == rfq.Id &&
                        o.Id != offer.Id &&
                        (o.Status == OfferStatus.Submitted || o.Status == OfferStatus.UnderReview))
            .ToListAsync(cancellationToken);

        foreach (var comp in competingOffers)
        {
            comp.Status = OfferStatus.Rejected;
            comp.RejectedAtUtc = now;
            comp.RejectedByUserId = userId;
            comp.RejectionReason = "Another offer was accepted for this RFQ.";
        }

        // Award the RFQ and link the winning offer
        rfq.Status = RfqStatus.Awarded;
        rfq.AwardedOfferId = offer.Id;
        rfq.AwardedAtUtc = now;
        rfq.AwardedByUserId = userId;
        rfq.AwardRationale = request.Notes;

        // Create the Deal atomically in the same database transaction
        var dealNumber = $"DEAL-{now:yyyyMM}-{Guid.NewGuid().ToString("N")[..6].ToUpperInvariant()}";
        var snapshotItems = offer.Items.Select(i => new DealItemSnapshot(
            i.RfqItemId,
            i.RfqItem?.MaterialName ?? "Material",
            i.UnitPrice,
            i.OfferedQuantity,
            i.TotalPrice,
            i.MaterialSpecifications,
            i.Notes,
            i.IsAlternative,
            i.IsAlternative ? ParseAlternative(i.AlternativeSpecValuesJson) : null)).ToList();

        var deliveryTermsSummary = $"{(offer.ShippingIncluded ? "Shipping Included" : "Ex-Works / Pickup")}; Payment: {offer.PaymentTerms}; Lead Time: {offer.DeliveryLeadTimeDays} days";

        var termsSnapshot = new DealCommercialTermsSnapshot(
            offer.Id,
            offer.RevisionNumber,
            offer.OfferNumber,
            rfq.Id,
            rfq.RfqNumber,
            rfq.Title,
            offer.TotalAmount,
            offer.Currency,
            offer.DeliveryLeadTimeDays,
            offer.ShippingIncluded,
            offer.PaymentTerms,
            deliveryTermsSummary,
            now.AddDays(offer.DeliveryLeadTimeDays),
            offer.ValidityDateUtc,
            offer.Notes,
            snapshotItems,
            offer.DepositPercent,
            offer.DeliveryScope?.ToString(),
            await _context.OfferDeliveryGovernorates.AsNoTracking().Where(g => g.OfferId == offer.Id).Select(g => g.GovernorateCode).ToListAsync(cancellationToken),
            offer.DeliveryCost,
            offer.TotalAmount,
            offer.BalanceDueDays);

        var termsSnapshotJson = JsonSerializer.Serialize(termsSnapshot);

        var deal = new Deal
        {
            DealNumber = dealNumber,
            RfqId = rfq.Id,
            OfferId = offer.Id,
            OfferRevisionNumber = offer.RevisionNumber,
            BuyerCompanyId = buyerCompany.Id,
            SupplierCompanyId = offer.SupplierCompanyId,
            // The order total is what the buyer pays the supplier: items + the quote's delivery cost.
            AgreedPrice = offer.TotalAmount + (offer.DeliveryCost ?? 0m),
            DepositPercent = offer.DepositPercent,
            BalanceDueDays = offer.BalanceDueDays,
            Currency = offer.Currency,
            Status = OrderStatus.Confirmed,
            DeliveryTerms = deliveryTermsSummary,
            EstimatedDeliveryDateUtc = now.AddDays(offer.DeliveryLeadTimeDays),
            CommercialTermsSnapshotJson = termsSnapshotJson,
            CreatedAtUtc = now
        };

        deal.RecordCreated(_currentUser.Id, now, OrderActor.Buyer);
        _context.Deals.Add(deal);

        await _context.SaveChangesAsync(cancellationToken);

        _logger.LogInformation("Offer {OfferNumber} accepted by Buyer {BuyerId} for RFQ {RfqNumber}. Deal {DealNumber} created. {CompetingCount} competing offers rejected.",
            offer.OfferNumber, buyerCompany.Id, rfq.RfqNumber, deal.DealNumber, competingOffers.Count);

        // Notify winning supplier
        await _notificationService.CreateNotificationsForCompanyMembersAsync(
            offer.SupplierCompanyId,
            null,
            NotificationType.OfferAccepted,
            "Offer Accepted",
            $"Your offer {offer.OfferNumber} for RFQ {rfq.RfqNumber} has been accepted! Deal {deal.DealNumber} has been created.",
            "Deal",
            deal.Id,
            $"offer_accepted_{offer.Id}",
            cancellationToken);

        if (offer.SupplierCompany?.PrimaryContactUser?.Email != null)
        {
            await _emailService.SendOfferAcceptedAsync(
                offer.SupplierCompany.PrimaryContactUser.Email,
                offer.SupplierCompany.LegalName,
                rfq.RfqNumber,
                offer.OfferNumber,
                cancellationToken);
        }

        // Notify buyer company about deal created
        await _notificationService.CreateNotificationsForCompanyMembersAsync(
            buyerCompany.Id,
            [CompanyRole.Owner, CompanyRole.Admin, CompanyRole.ProcurementManager],
            NotificationType.DealCreated,
            "Deal Created",
            $"Deal {deal.DealNumber} was created for RFQ {rfq.RfqNumber} and is awaiting mutual confirmation.",
            "Deal",
            deal.Id,
            $"deal_created_{deal.Id}",
            cancellationToken);

        // Notify competing suppliers
        foreach (var comp in competingOffers)
        {
            await _notificationService.CreateNotificationsForCompanyMembersAsync(
                comp.SupplierCompanyId,
                null,
                NotificationType.OfferRejected,
                "Offer Not Accepted",
                $"Your offer {comp.OfferNumber} for RFQ {rfq.RfqNumber} was not accepted.",
                "Offer",
                comp.Id,
                $"offer_rejected_{comp.Id}",
                cancellationToken);

            if (comp.SupplierCompany?.PrimaryContactUser?.Email != null)
            {
                await _emailService.SendOfferRejectedAsync(
                    comp.SupplierCompany.PrimaryContactUser.Email,
                    comp.SupplierCompany.LegalName,
                    rfq.RfqNumber,
                    comp.OfferNumber,
                    "Another offer was accepted for this RFQ.",
                    cancellationToken);
            }
        }

        return MapToDetailResponse(offer, isSupplierOwner: false, dealId: deal.Id);
    }

    // -------------------------------------------------------------------------
    // 9. Reject Offer
    // -------------------------------------------------------------------------

    public async Task<OfferDetailResponse> RejectOfferAsync(
        Guid offerId,
        RejectOfferRequest request,
        CancellationToken cancellationToken = default)
    {
        var (buyerCompany, member) = await RequireBuyerMemberAsync(cancellationToken);
        var now = _dateTimeProvider.UtcNow;
        var userId = _currentUser.Id;

        var offer = await _context.Offers
            .Include(o => o.Rfq)
            .Include(o => o.SupplierCompany)
                .ThenInclude(c => c!.PrimaryContactUser)
            .Include(o => o.Items)
                .ThenInclude(i => i.RfqItem)
            .FirstOrDefaultAsync(o => o.Id == offerId, cancellationToken)
            ?? throw new NotFoundException($"Offer with ID '{offerId}' was not found.");

        var rfq = offer.Rfq
            ?? throw new NotFoundException($"Associated RFQ '{offer.RfqId}' was not found.");

        if (rfq.BuyerCompanyId != buyerCompany.Id)
        {
            throw new ForbiddenException("Only the owning buyer company can reject offers for this RFQ.");
        }

        if (offer.Status != OfferStatus.Submitted && offer.Status != OfferStatus.UnderReview)
        {
            throw new ConflictException($"Cannot reject offer in '{offer.Status}' status. Only Submitted or UnderReview offers can be rejected.");
        }

        offer.Status = OfferStatus.Rejected;
        offer.RejectedAtUtc = now;
        offer.RejectedByUserId = userId;
        offer.RejectionReason = request.Reason.Trim();

        await _context.SaveChangesAsync(cancellationToken);

        _logger.LogInformation("Offer {OfferNumber} rejected by Buyer {BuyerId}",
            offer.OfferNumber, buyerCompany.Id);

        await _notificationService.CreateNotificationsForCompanyMembersAsync(
            offer.SupplierCompanyId,
            null,
            NotificationType.OfferRejected,
            "Offer Rejected",
            $"Your offer {offer.OfferNumber} for RFQ {rfq.RfqNumber} was rejected. Reason: {request.Reason}",
            "Offer",
            offer.Id,
            $"offer_rejected_{offer.Id}",
            cancellationToken);

        if (offer.SupplierCompany?.PrimaryContactUser?.Email != null)
        {
            await _emailService.SendOfferRejectedAsync(
                offer.SupplierCompany.PrimaryContactUser.Email,
                offer.SupplierCompany.LegalName,
                rfq.RfqNumber,
                offer.OfferNumber,
                request.Reason,
                cancellationToken);
        }

        return MapToDetailResponse(offer, isSupplierOwner: false);
    }

    public async Task<OfferDetailResponse> WithdrawOfferAsync(
        Guid offerId,
        WithdrawOfferRequest? request = null,
        CancellationToken cancellationToken = default)
    {
        var (supplierCompany, member) = await RequireSupplierMemberAsync(cancellationToken);
        var now = _dateTimeProvider.UtcNow;
        var userId = _currentUser.Id;

        var offer = await _context.Offers
            .Include(o => o.Rfq)
            .Include(o => o.SupplierCompany)
            .Include(o => o.Items)
                .ThenInclude(i => i.RfqItem)
            .FirstOrDefaultAsync(o => o.Id == offerId, cancellationToken)
            ?? throw new NotFoundException($"Offer with ID '{offerId}' was not found.");

        if (offer.SupplierCompanyId != supplierCompany.Id)
        {
            throw new ForbiddenException("You are not authorized to withdraw another company's offer.");
        }

        // Idempotency: duplicate withdrawal returns existing state
        if (offer.Status == OfferStatus.Withdrawn)
        {
            return MapToDetailResponse(offer, isSupplierOwner: true);
        }

        if (offer.Status == OfferStatus.Accepted)
        {
            throw new ConflictException("Cannot withdraw an offer that has already been accepted.");
        }

        if (offer.Status == OfferStatus.Superseded)
        {
            throw new ConflictException("Cannot withdraw an offer that has been superseded by a newer revision.");
        }

        if (offer.Status == OfferStatus.Rejected)
        {
            throw new ConflictException("Cannot withdraw an offer that has already been rejected.");
        }

        if (offer.Status == OfferStatus.Expired)
        {
            throw new ConflictException("Cannot withdraw an offer that has already expired.");
        }

        if (offer.Status != OfferStatus.Submitted && offer.Status != OfferStatus.UnderReview)
        {
            throw new ConflictException($"Cannot withdraw offer in '{offer.Status}' status. Only Submitted or UnderReview offers can be withdrawn.");
        }

        var rfq = offer.Rfq
            ?? throw new NotFoundException($"Associated RFQ '{offer.RfqId}' was not found.");

        offer.Status = OfferStatus.Withdrawn;
        offer.WithdrawnAtUtc = now;
        offer.WithdrawnByUserId = userId;
        offer.WithdrawalReason = request?.Reason?.Trim();

        await _context.SaveChangesAsync(cancellationToken);

        _logger.LogInformation("Offer {OfferNumber} ({OfferId}) withdrawn by Supplier {SupplierId}",
            offer.OfferNumber, offer.Id, supplierCompany.Id);

        // Notify the buyer company
        await _notificationService.CreateNotificationsForCompanyMembersAsync(
            rfq.BuyerCompanyId,
            null,
            NotificationType.OfferWithdrawn,
            "Offer Withdrawn",
            $"Supplier '{supplierCompany.TradeName}' has withdrawn offer {offer.OfferNumber} for RFQ '{rfq.RfqNumber}'.",
            "Offer",
            offer.Id,
            $"offer_withdrawn_{offer.Id}",
            cancellationToken);

        return MapToDetailResponse(offer, isSupplierOwner: true);
    }

    // -------------------------------------------------------------------------
    // Helper Methods
    // -------------------------------------------------------------------------

    /// <summary>Per RFQ item: the JSON of the alternative spec values (checked against the sector template), or null when the item matches the request.</summary>
    private async Task<Dictionary<Guid, string?>> CleanAlternativesAsync(
        IReadOnlyList<CreateOfferItemRequest> items, ICollection<RfqItem> rfqItems, CancellationToken cancellationToken)
    {
        var result = new Dictionary<Guid, string?>();
        if (!items.Any(i => i.IsAlternative))
        {
            foreach (var i in items) result[i.RfqItemId] = null;
            return result;
        }
        var fieldsByCategory = await SpecTemplates.FieldsByCategoryAsync(_context, rfqItems.Select(r => r.CategoryId), cancellationToken);
        foreach (var item in items)
        {
            if (!item.IsAlternative) { result[item.RfqItemId] = null; continue; }
            var categoryId = rfqItems.First(r => r.Id == item.RfqItemId).CategoryId;
            fieldsByCategory.TryGetValue(categoryId, out var fields);
            var clean = SpecTemplates.CleanAlternative(fields, item.AlternativeSpecValues)
                ?? throw new ValidationException("Items", "Say which spec values you changed (a short value for each).", ErrorCodes.OfferAlternativeInvalid);
            result[item.RfqItemId] = JsonSerializer.Serialize(clean);
        }
        return result;
    }

    private static IReadOnlyDictionary<string, string>? ParseAlternative(string? json)
    {
        if (string.IsNullOrWhiteSpace(json)) return null;
        try { return JsonSerializer.Deserialize<Dictionary<string, string>>(json); }
        catch (JsonException) { return null; }
    }

    private static void ValidateOfferItems(
        IReadOnlyList<CreateOfferItemRequest> offeredItems,
        ICollection<RfqItem> rfqItems)
    {
        if (offeredItems.Count == 0)
        {
            throw new ValidationException("Items", "At least one offer line item is required.").WithCode(ErrorCodes.OfferItemsRequired);
        }

        var rfqItemIds = rfqItems.Select(i => i.Id).ToHashSet();
        var offeredIds = new HashSet<Guid>();

        foreach (var item in offeredItems)
        {
            if (!rfqItemIds.Contains(item.RfqItemId))
            {
                throw new ValidationException("Items", $"Offered item '{item.RfqItemId}' does not belong to the specified RFQ.");
            }

            if (!offeredIds.Add(item.RfqItemId))
            {
                throw new ValidationException("Items", $"Duplicate line item reference for RFQ item '{item.RfqItemId}'.");
            }

            // Partial offers are fine (the supplier has less in stock), more than requested is not.
            var requested = rfqItems.First(r => r.Id == item.RfqItemId).Quantity;
            if (item.OfferedQuantity > requested)
            {
                throw new ValidationException("Items", $"The offered quantity cannot be more than the requested {requested:0.####}.", ErrorCodes.OfferQuantityTooHigh);
            }

            if (QuoteRules.AlternativeError(item.IsAlternative, item.AlternativeSpecValues) is { } altError)
            {
                throw new ValidationException("Items", "Say which spec values you changed (a short value for each).", altError);
            }
        }

        // All RFQ items must be covered
        if (offeredIds.Count != rfqItemIds.Count)
        {
            throw new ValidationException("Items", "The offer must include pricing for all requested items in the RFQ.").WithCode(ErrorCodes.OfferItemsIncomplete);
        }
    }

    private async Task<OfferDetailResponse> GetOfferDetailAsync(
        Guid offerId,
        Guid callerCompanyId,
        CancellationToken cancellationToken)
    {
        var offer = await _context.Offers
            .AsNoTracking()
            .Include(o => o.Rfq)
            .Include(o => o.SupplierCompany)
            .Include(o => o.Items)
                .ThenInclude(i => i.RfqItem)
            .FirstOrDefaultAsync(o => o.Id == offerId, cancellationToken)
            ?? throw new NotFoundException($"Offer with ID '{offerId}' was not found.");

        var isSupplier = offer.SupplierCompanyId == callerCompanyId;
        var isBuyer = offer.Rfq?.BuyerCompanyId == callerCompanyId;

        if (!isSupplier && !isBuyer)
        {
            throw new NotFoundException($"Offer with ID '{offerId}' was not found.");
        }

        return (await EnrichAsync([offer], o => MapToDetailResponse(o, isSupplierOwner: isSupplier), withSupplier: isBuyer, cancellationToken))[0];
    }

    // -------------------------------------------------------------------------
    // Item 13: quote terms (deposit, delivery scope, governorates, delivery cost)
    // -------------------------------------------------------------------------

    private async Task<IReadOnlyList<Governorate>> GovernorateRowsAsync(CancellationToken cancellationToken)
    {
        var rows = await _context.Governorates.AsNoTracking().ToListAsync(cancellationToken);
        return rows.Count > 0 ? rows : GovernorateSeed.Egypt; // empty only before the seed ran (in-memory tests)
    }

    /// <summary>Validates against the Governorates table and sets the terms. Pickup forces cost 0; "shipping included" = delivered at cost 0.</summary>
    private async Task ApplyQuoteTermsAsync(Offer offer, decimal? depositPercent, string? scopeText, IReadOnlyList<string>? codes, decimal? cost, int? balanceDueDays, CancellationToken cancellationToken)
    {
        if (!QuoteRules.IsValidBalanceDays(balanceDueDays))
            throw new ValidationException("BalanceDueDays", QuoteRules.BalanceMessage, ErrorCodes.QuoteBalanceInvalid);
        if (!QuoteRules.IsValidDeposit(depositPercent))
            throw new ValidationException("DepositPercent", QuoteRules.DepositMessage, ErrorCodes.QuoteDepositInvalid);
        var scope = QuoteRules.ParseScope(scopeText)
            ?? throw new ValidationException("DeliveryScope", "Choose where you deliver.", ErrorCodes.QuoteDeliveryScopeRequired);

        offer.DepositPercent = depositPercent;
        offer.BalanceDueDays = QuoteRules.NormalizeBalanceDays(depositPercent, balanceDueDays);
        offer.DeliveryScope = scope;
        offer.DeliveryGovernorates.Clear();

        if (scope == DeliveryScope.SelectedGovernorates)
        {
            var table = await GovernorateRowsAsync(cancellationToken);
            foreach (var raw in codes ?? [])
            {
                var g = GovernorateMatcher.Match(table, raw);
                if (g is null || !g.IsActive)
                    throw new ValidationException("DeliveryGovernorateCodes", "Unknown governorate: " + raw, ErrorCodes.GovernorateInvalid);
                if (offer.DeliveryGovernorates.All(x => x.GovernorateCode != g.Code))
                    offer.DeliveryGovernorates.Add(new OfferDeliveryGovernorate { GovernorateCode = g.Code });
            }
            if (offer.DeliveryGovernorates.Count == 0)
                throw new ValidationException("DeliveryGovernorateCodes", "Choose at least one governorate you deliver to.", ErrorCodes.QuoteDeliveryGovernoratesRequired);
        }

        if (scope == DeliveryScope.WarehousePickup)
        {
            offer.DeliveryCost = 0m;
        }
        else
        {
            if (!QuoteRules.IsValidDeliveryCost(cost))
                throw new ValidationException("DeliveryCost", "Enter the delivery cost (0 if included).", ErrorCodes.QuoteDeliveryCostInvalid);
            offer.DeliveryCost = cost;
        }
        offer.ShippingIncluded = scope != DeliveryScope.WarehousePickup && offer.DeliveryCost == 0m;
    }

    /// <summary>Does the quote deliver to this governorate code? Null when unknown (older quote or unmapped RFQ governorate).</summary>
    internal static bool? DeliversTo(DeliveryScope? scope, IEnumerable<string> offerCodes, string? buyerGovernorateCode) => scope switch
    {
        null => null,
        DeliveryScope.AllEgypt => true,
        DeliveryScope.WarehousePickup => false,
        DeliveryScope.SelectedGovernorates => buyerGovernorateCode is null ? null : offerCodes.Contains(buyerGovernorateCode, StringComparer.OrdinalIgnoreCase),
        _ => null,
    };

    private async Task<List<OfferDetailResponse>> EnrichAsync(IReadOnlyList<Offer> offers, Func<Offer, OfferDetailResponse> map, bool withSupplier, CancellationToken cancellationToken)
    {
        var ids = offers.Select(o => o.Id).ToList();
        var codes = await _context.OfferDeliveryGovernorates.AsNoTracking().Where(x => ids.Contains(x.OfferId)).ToListAsync(cancellationToken);
        var names = (await GovernorateRowsAsync(cancellationToken)).ToDictionary(g => g.Code, StringComparer.OrdinalIgnoreCase);

        // Labels (both languages) for the spec values a supplier changed, from the sector template.
        var altCategories = offers.SelectMany(o => o.Items).Where(i => i.IsAlternative && i.RfqItem is not null).Select(i => i.RfqItem!.CategoryId).Distinct().ToList();
        var altFields = altCategories.Count > 0
            ? await SpecTemplates.FieldsByCategoryAsync(_context, altCategories, cancellationToken)
            : new Dictionary<Guid, IReadOnlyList<DealZone.Application.Rfqs.DTOs.SpecField>>();

        var ratings = new Dictionary<Guid, (decimal Avg, int Count)>();
        var completed = new Dictionary<Guid, int>();
        var invoices = new Dictionary<Guid, (bool? Value, string? Source)>();
        if (withSupplier && offers.Count > 0)
        {
            invoices = await SupplierInvoicesResolver.ResolveAsync(
                _context, offers.Where(o => o.SupplierCompany is not null).Select(o => o.SupplierCompany!).DistinctBy(c => c.Id).ToList(), cancellationToken);
            var supplierIds = offers.Select(o => o.SupplierCompanyId).Distinct().ToList();
            ratings = (await _context.Reviews.AsNoTracking()
                    .Where(r => supplierIds.Contains(r.TargetCompanyId) && !r.IsDeleted)
                    .GroupBy(r => r.TargetCompanyId)
                    .Select(g => new { g.Key, Avg = g.Average(r => (decimal)r.Rating), Count = g.Count() })
                    .ToListAsync(cancellationToken))
                .ToDictionary(x => x.Key, x => (Math.Round(x.Avg, 1), x.Count));
            completed = (await _context.Deals.AsNoTracking()
                    .Where(d => supplierIds.Contains(d.SupplierCompanyId) && (d.Status == OrderStatus.Completed || d.Status == OrderStatus.Rated))
                    .GroupBy(d => d.SupplierCompanyId)
                    .Select(g => new { g.Key, Count = g.Count() })
                    .ToListAsync(cancellationToken))
                .ToDictionary(x => x.Key, x => x.Count);
        }

        return offers.Select(o =>
        {
            var mine = codes.Where(c => c.OfferId == o.Id).Select(c => c.GovernorateCode).ToList();
            var terms = new QuoteTermsResponse(
                o.DepositPercent,
                _payments.DepositPercentFor(o.DepositPercent),
                o.DeliveryScope?.ToString(),
                mine.Select(c => names.TryGetValue(c, out var g) ? new GovernorateRef(g.Code, g.NameAr, g.NameEn) : new GovernorateRef(c, c, c)).ToList(),
                o.DeliveryCost,
                o.TotalAmount,
                o.TotalAmount + (o.DeliveryCost ?? 0m),
                DeliversTo(o.DeliveryScope, mine, o.Rfq?.DeliveryGovernorateCode),
                o.BalanceDueDays);

            SupplierComparisonInfo? supplier = null;
            if (withSupplier && o.SupplierCompany is { } c)
            {
                ratings.TryGetValue(c.Id, out var rating);
                supplier = new SupplierComparisonInfo(
                    c.Governorate, c.City,
                    c.VerificationStatus == CompanyVerificationStatus.Approved,
                    SupplierVerificationLevelOf(c),
                    rating.Count > 0 ? rating.Avg : null, rating.Count,
                    completed.GetValueOrDefault(c.Id),
                    SupplierMinOrderOf(c), invoices.GetValueOrDefault(c.Id).Value, SupplierYearsActiveOf(c),
                    invoices.GetValueOrDefault(c.Id).Source);
            }
            var mapped = map(o) with { Terms = terms, Supplier = supplier };
            if (altCategories.Count > 0)
            {
                var categoryByItem = o.Items.Where(i => i.RfqItem is not null).ToDictionary(i => i.Id, i => i.RfqItem!.CategoryId);
                mapped = mapped with
                {
                    Items = mapped.Items.Select(i => i.IsAlternative && i.AlternativeSpecValues is { Count: > 0 } && categoryByItem.TryGetValue(i.Id, out var cat)
                        ? i with { AlternativeSpecDisplay = SpecTemplates.Display(JsonSerializer.Serialize(i.AlternativeSpecValues), altFields.GetValueOrDefault(cat)) }
                        : i).ToList()
                };
            }
            return mapped;
        }).ToList();
    }

    // Supplier profile fields (item 14).
    private static string? SupplierVerificationLevelOf(Company c) =>
        c.VerificationStatus == CompanyVerificationStatus.Approved && c.VerificationLevel != VerificationLevel.None ? c.VerificationLevel.ToString() : null;
    private static string? SupplierMinOrderOf(Company c) => c.MinimumOrder;
    private int? SupplierYearsActiveOf(Company c) => SupplierProfileRules.YearsActive(c.EstablishedYear, _dateTimeProvider.UtcNow);

    private static string GenerateOfferNumber(DateTimeOffset date)
    {
        var prefix = date.ToString("yyyyMM");
        var randomSuffix = Guid.NewGuid().ToString("N")[..6].ToUpperInvariant();
        return $"OFFER-{prefix}-{randomSuffix}";
    }

    private static OfferDetailResponse MapToDetailResponse(Offer offer, bool isSupplierOwner, Guid? dealId = null)
    {
        var items = offer.Items
            .Select(i => new OfferItemResponse(
                i.Id,
                i.RfqItemId,
                i.RfqItem?.MaterialName ?? string.Empty,
                i.UnitPrice,
                i.OfferedQuantity,
                i.TotalPrice,
                i.MaterialSpecifications,
                i.Notes,
                i.IsAlternative,
                i.IsAlternative ? ParseAlternative(i.AlternativeSpecValuesJson) : null,
                i.RfqItem?.Quantity))
            .ToList();

        // Privacy sanitization: Only show TradeName (or verified fallback) to buyer; never expose tax/phone/address
        var supplierName = isSupplierOwner
            ? (!string.IsNullOrWhiteSpace(offer.SupplierCompany?.TradeName) ? offer.SupplierCompany.TradeName : offer.SupplierCompany?.LegalName ?? string.Empty)
            : (!string.IsNullOrWhiteSpace(offer.SupplierCompany?.TradeName) ? offer.SupplierCompany.TradeName : "Verified Supplier");

        return new OfferDetailResponse(
            offer.Id,
            offer.OfferNumber,
            offer.RfqId,
            offer.Rfq?.RfqNumber ?? string.Empty,
            offer.Rfq?.Title ?? string.Empty,
            offer.SupplierCompanyId,
            supplierName,
            offer.SupplierCompany?.Governorate ?? string.Empty,
            offer.SupplierCompany?.City ?? string.Empty,
            offer.OriginalOfferId,
            offer.RevisionNumber,
            offer.Status.ToString(),
            offer.TotalAmount,
            offer.Currency,
            offer.ValidityDateUtc,
            offer.DeliveryLeadTimeDays,
            offer.ShippingIncluded,
            offer.PaymentTerms,
            offer.Notes,
            offer.ChangeSummary,
            offer.RejectionReason,
            offer.SubmittedAtUtc,
            offer.AcceptedAtUtc,
            offer.RejectedAtUtc,
            isSupplierOwner,
            items,
            dealId,
            offer.WithdrawnAtUtc,
            offer.WithdrawalReason);
    }

    private static OfferSummaryResponse MapToSummaryResponse(Offer offer)
    {
        var supplierName = !string.IsNullOrWhiteSpace(offer.SupplierCompany?.TradeName)
            ? offer.SupplierCompany.TradeName
            : "Verified Supplier";

        return new OfferSummaryResponse(
            offer.Id,
            offer.OfferNumber,
            offer.RfqId,
            offer.Rfq?.RfqNumber ?? string.Empty,
            offer.Rfq?.Title ?? string.Empty,
            offer.SupplierCompanyId,
            supplierName,
            offer.RevisionNumber,
            offer.Status.ToString(),
            offer.TotalAmount,
            offer.Currency,
            offer.ValidityDateUtc,
            offer.DeliveryLeadTimeDays,
            offer.ShippingIncluded,
            offer.Items.Count,
            offer.SubmittedAtUtc);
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

    private async Task<(Company company, CompanyMember member)> RequireSupplierMemberAsync(
        CancellationToken cancellationToken)
    {
        var (company, member) = await RequireApprovedCompanyAsync(cancellationToken);
        company.AssertCanOperateAsSupplier();

        if (member.Role != CompanyRole.Owner &&
            member.Role != CompanyRole.Admin &&
            member.Role != CompanyRole.SalesManager)
        {
            throw new ForbiddenException("Only company Owners, Admins, or Sales Managers are authorized to submit or revise offers.");
        }

        return (company, member);
    }

    private async Task<(Company company, CompanyMember member)> RequireBuyerMemberAsync(
        CancellationToken cancellationToken)
    {
        var (company, member) = await RequireApprovedCompanyAsync(cancellationToken);
        company.AssertCanOperateAsBuyer();

        if (member.Role != CompanyRole.Owner &&
            member.Role != CompanyRole.Admin &&
            member.Role != CompanyRole.ProcurementManager)
        {
            throw new ForbiddenException("Only company Owners, Admins, or Procurement Managers are authorized to accept or reject offers.");
        }

        return (company, member);
    }
}
