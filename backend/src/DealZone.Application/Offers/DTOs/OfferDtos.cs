namespace DealZone.Application.Offers.DTOs;

public record CreateOfferItemRequest(
    Guid RfqItemId,
    decimal UnitPrice,
    decimal OfferedQuantity,
    string? MaterialSpecifications = null,
    string? Notes = null,
    bool IsAlternative = false,
    IReadOnlyDictionary<string, string>? AlternativeSpecValues = null);

public record CreateOfferRequest(
    int DeliveryLeadTimeDays,
    bool ShippingIncluded,
    string PaymentTerms,
    DateTimeOffset ValidityDateUtc,
    string? Currency,
    string? Notes,
    IReadOnlyList<CreateOfferItemRequest> Items,
    decimal? DepositPercent = null,
    string? DeliveryScope = null,
    IReadOnlyList<string>? DeliveryGovernorateCodes = null,
    decimal? DeliveryCost = null,
    int? BalanceDueDays = null);

public record ReviseOfferRequest(
    int DeliveryLeadTimeDays,
    bool ShippingIncluded,
    string PaymentTerms,
    DateTimeOffset ValidityDateUtc,
    string? Currency,
    string? Notes,
    string? ChangeSummary,
    IReadOnlyList<CreateOfferItemRequest> Items,
    decimal? DepositPercent = null,
    string? DeliveryScope = null,
    IReadOnlyList<string>? DeliveryGovernorateCodes = null,
    decimal? DeliveryCost = null,
    int? BalanceDueDays = null);

public record AcceptOfferRequest(string? Notes = null);

public record RejectOfferRequest(string Reason);

public record WithdrawOfferRequest(string? Reason = null);

public record OfferItemResponse(
    Guid Id,
    Guid RfqItemId,
    string RfqItemMaterialName,
    decimal UnitPrice,
    decimal OfferedQuantity,
    decimal TotalPrice,
    string? MaterialSpecifications,
    string? Notes,
    bool IsAlternative = false,
    IReadOnlyDictionary<string, string>? AlternativeSpecValues = null,
    decimal? RequestedQuantity = null,
    IReadOnlyList<DealZone.Application.Rfqs.DTOs.SpecValueDisplay>? AlternativeSpecDisplay = null);

public record OfferDetailResponse(
    Guid Id,
    string OfferNumber,
    Guid RfqId,
    string RfqNumber,
    string RfqTitle,
    Guid SupplierCompanyId,
    string SupplierCompanyName,
    string SupplierGovernorate,
    string SupplierCity,
    Guid? OriginalOfferId,
    int RevisionNumber,
    string Status,
    decimal TotalAmount,
    string Currency,
    DateTimeOffset ValidityDateUtc,
    int DeliveryLeadTimeDays,
    bool ShippingIncluded,
    string PaymentTerms,
    string? Notes,
    string? ChangeSummary,
    string? RejectionReason,
    DateTimeOffset SubmittedAtUtc,
    DateTimeOffset? AcceptedAtUtc,
    DateTimeOffset? RejectedAtUtc,
    bool IsOwner,
    IReadOnlyList<OfferItemResponse> Items,
    Guid? DealId = null,
    DateTimeOffset? WithdrawnAtUtc = null,
    string? WithdrawalReason = null,
    QuoteTermsResponse? Terms = null,
    SupplierComparisonInfo? Supplier = null);

/// <summary>
/// Item 13 quote terms. DepositPercent is what the supplier asked (null on older quotes);
/// EffectiveDepositPercent is what applies (the global default when null). DeliversToBuyer is null when unknown (older quote).
/// </summary>
public record QuoteTermsResponse(
    decimal? DepositPercent,
    decimal EffectiveDepositPercent,
    string? DeliveryScope,
    IReadOnlyList<GovernorateRef> DeliveryGovernorates,
    decimal? DeliveryCost,
    decimal ItemsTotal,
    decimal GrandTotal,
    bool? DeliversToBuyer,
    int? BalanceDueDays = null);

public record GovernorateRef(string Code, string NameAr, string NameEn);

/// <summary>What the buyer may see about a supplier before confirmation (no contact data).</summary>
public record SupplierComparisonInfo(
    string? Governorate,
    string? City,
    bool IsVerified,
    string? VerificationLevel,
    decimal? AverageRating,
    int ReviewCount,
    int CompletedDeals,
    string? MinOrderQuantity,
    bool? IssuesInvoices,
    int? YearsActive,
    string? IssuesInvoicesSource = null);

public record OfferSummaryResponse(
    Guid Id,
    string OfferNumber,
    Guid RfqId,
    string RfqNumber,
    string RfqTitle,
    Guid SupplierCompanyId,
    string SupplierCompanyName,
    int RevisionNumber,
    string Status,
    decimal TotalAmount,
    string Currency,
    DateTimeOffset ValidityDateUtc,
    int DeliveryLeadTimeDays,
    bool ShippingIncluded,
    int ItemCount,
    DateTimeOffset SubmittedAtUtc);

public record OfferRevisionSummaryResponse(
    Guid Id,
    string OfferNumber,
    int RevisionNumber,
    string Status,
    decimal TotalAmount,
    string Currency,
    DateTimeOffset ValidityDateUtc,
    int DeliveryLeadTimeDays,
    bool ShippingIncluded,
    string PaymentTerms,
    string? ChangeSummary,
    DateTimeOffset SubmittedAtUtc);

public record OfferFilter(
    Guid? RfqId = null,
    string? Status = null,
    int PageNumber = 1,
    int PageSize = 20,
    string? SortBy = null,
    bool SortDescending = false);

