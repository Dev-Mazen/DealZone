using DealZone.Domain.Deals;

namespace DealZone.Application.Deals.DTOs;

public record DealItemSnapshot(
    Guid RfqItemId,
    string MaterialName,
    decimal UnitPrice,
    decimal OfferedQuantity,
    decimal TotalPrice,
    string? MaterialSpecifications,
    string? Notes,
    bool IsAlternative = false,
    IReadOnlyDictionary<string, string>? AlternativeSpecValues = null);

public record DealCommercialTermsSnapshot(
    Guid OfferId,
    int OfferRevisionNumber,
    string OfferNumber,
    Guid RfqId,
    string RfqNumber,
    string RfqTitle,
    decimal TotalAmount,
    string Currency,
    int DeliveryLeadTimeDays,
    bool ShippingIncluded,
    string PaymentTerms,
    string? DeliveryTerms,
    DateTimeOffset? EstimatedDeliveryDateUtc,
    DateTimeOffset ValidityDateUtc,
    string? Notes,
    IReadOnlyList<DealItemSnapshot> Items,
    decimal? DepositPercent = null,
    string? DeliveryScope = null,
    IReadOnlyList<string>? DeliveryGovernorateCodes = null,
    decimal? DeliveryCost = null,
    decimal? ItemsTotal = null,
    int? BalanceDueDays = null);

/// <summary>Optional body of the PO confirm call: the buyer's exact delivery address (RFQ deals that have none).</summary>
public record ConfirmDealRequest(string? DeliveryAddress = null);

public record CancelDealRequest(string Reason);

public record CreateDisputeRequest(DisputeCategory Category, string Description);

/// <summary>Admin outcome. <paramref name="TargetStatus"/> is required (and only used) with ReturnToStatus.</summary>
public record ResolveDisputeRequest(
    DisputeResolutionAction Action,
    string ResolutionNotes,
    OrderStatus? TargetStatus = null,
    DisputeFavor Favor = DisputeFavor.Neutral);

/// <summary>The other party's reply to a dispute.</summary>
public record DisputeResponseRequest(string Note);

public record DisputeEvidenceResponse(
    Guid Id,
    Guid UploadedByCompanyId,
    string UploadedByCompanyName,
    bool IsMine,
    string? Note,
    string FileName,
    string ContentType,
    long SizeBytes,
    DateTimeOffset UploadedAtUtc);

public record DisputeEvidenceFileResult(Stream Content, string ContentType, string FileName);

public record DisputeSummaryResponse(
    Guid Id,
    Guid DealId,
    string DealNumber,
    Guid OpenedByCompanyId,
    string OpenedByCompanyName,
    string Category,
    string Reason,
    string Description,
    string Status,
    DateTimeOffset OpenedAtUtc,
    DateTimeOffset? ResolvedAtUtc,
    string? ResolutionNotes,
    string? ResolutionAction = null,
    string? ResponseNote = null,
    DateTimeOffset? RespondedAtUtc = null);

public record DisputeDetailResponse(
    Guid Id,
    Guid DealId,
    string DealNumber,
    Guid OpenedByCompanyId,
    string OpenedByCompanyName,
    string Category,
    string Reason,
    string Description,
    string Status,
    string? ResolutionAction,
    string? ResolutionNotes,
    Guid? ResolvedByUserId,
    DateTimeOffset OpenedAtUtc,
    DateTimeOffset? ResolvedAtUtc,
    DealSummaryResponse? Deal,
    string? ResolutionTargetStatus = null,
    string? ResolutionFavor = null,
    Guid? RespondedByCompanyId = null,
    string? ResponseNote = null,
    DateTimeOffset? RespondedAtUtc = null,
    IReadOnlyList<DisputeEvidenceResponse>? Evidence = null,
    bool CanRespond = false,
    bool CanAddEvidence = false);

public record DealSummaryResponse(
    Guid Id,
    string DealNumber,
    Guid? RfqId,
    string RfqNumber,
    string RfqTitle,
    Guid? OfferId,
    string OfferNumber,
    Guid BuyerCompanyId,
    string BuyerCompanyName,
    Guid SupplierCompanyId,
    string SupplierCompanyName,
    decimal AgreedPrice,
    string Currency,
    string Status,
    DateTimeOffset CreatedAtUtc,
    DateTimeOffset? ConfirmedAtUtc,
    DateTimeOffset? CompletedAtUtc,
    DateTimeOffset? CancelledAtUtc,
    string? MaterialCategory = null,
    string? DeliveryZone = null,
    string? PaymentTerms = null,
    int? LeadTimeDays = null,
    bool? ShippingIncluded = null,
    string DealSource = "Rfq",
    Guid? DirectPurchaseId = null,
    string? DirectPurchaseNumber = null,
    string? MaterialCategoryAr = null,
    string? ReferenceNumber = null);

public record DealDetailResponse(
    Guid Id,
    string DealNumber,
    Guid? RfqId,
    string RfqNumber,
    string RfqTitle,
    Guid? OfferId,
    string OfferNumber,
    int? OfferRevisionNumber,
    Guid BuyerCompanyId,
    string BuyerCompanyName,
    Guid SupplierCompanyId,
    string SupplierCompanyName,
    decimal AgreedPrice,
    string Currency,
    string Status,
    bool ConfirmedByBuyer,
    DateTimeOffset? ConfirmedByBuyerAtUtc,
    bool ConfirmedBySupplier,
    DateTimeOffset? ConfirmedBySupplierAtUtc,
    DateTimeOffset? ConfirmedAtUtc,
    DateTimeOffset? StartedAtUtc,
    DateTimeOffset? CompletedAtUtc,
    DateTimeOffset? CancelledAtUtc,
    string? CancellationReason,
    Guid? CancellationRequestedByCompanyId,
    string? CancellationRequestReason,
    string? DeliveryTerms,
    DateTimeOffset? EstimatedDeliveryDateUtc,
    DateTimeOffset CreatedAtUtc,
    DealCommercialTermsSnapshot? CommercialTerms,
    IReadOnlyList<DisputeSummaryResponse> Disputes,
    string DealSource = "Rfq",
    Guid? DirectPurchaseId = null,
    string? DirectPurchaseNumber = null,
    bool PurchaseOrderConfirmed = false,
    IReadOnlyList<OrderStatusHistoryResponse>? StatusHistory = null,
    DealContactsResponse? Contacts = null,
    DirectOrderInfo? DirectOrder = null,
    string? ReferenceNumber = null);

/// <summary>Item 12: direct-order prices for the confirmation step (listed vs the supplier's price) and the supplier's note.</summary>
public record DirectOrderInfo(decimal ListedUnitPrice, decimal UnitPrice, decimal Quantity, decimal VatRate, decimal TotalPrice, string? SupplierNote);

/// <summary>
/// Contact data of both parties. Mobile, WhatsApp number and detailed address are null unless the viewer may see them
/// (own company, admin, or both parties confirmed the PO). Enforced here on the backend, not only in the UI.
/// </summary>
public record DealContactsResponse(
    string? PurchaseOrderNumber,
    bool Unlocked,
    DealPartyContact Buyer,
    DealPartyContact Supplier);

/// <summary>WhatsAppNumber is the international number without "+" (for a plain wa.me link; no WhatsApp API).</summary>
public record DealPartyContact(
    string CompanyName,
    string? Governorate,
    string? City,
    string? Mobile,
    string? WhatsAppNumber,
    string? Address,
    string? LegalName = null);

/// <summary>One entry of the order timeline (status names are OrderStatus values; the UI translates them).</summary>
public record OrderStatusHistoryResponse(
    string? FromStatus,
    string ToStatus,
    string Actor,
    string? Note,
    DateTimeOffset ChangedAtUtc);

public record AdminChangeOrderStatusRequest(string Status, string? Note);

