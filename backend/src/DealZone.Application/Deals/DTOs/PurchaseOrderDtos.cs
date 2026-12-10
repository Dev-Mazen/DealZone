namespace DealZone.Application.Deals.DTOs;

/// <summary>Immutable terms of a purchase order, stored as JSON when the PO is issued.</summary>
public record PurchaseOrderSnapshot(
    string Number,
    DateTimeOffset IssuedAtUtc,
    string DealNumber,
    PurchaseOrderParty Buyer,
    PurchaseOrderParty Supplier,
    IReadOnlyList<PurchaseOrderLine> Lines,
    decimal Total,
    string Currency,
    bool? ShippingIncluded,
    int? DeliveryLeadTimeDays,
    DateTimeOffset? EstimatedDeliveryDateUtc,
    string? PaymentTerms,
    decimal DepositPercent,
    decimal DepositAmount,
    decimal BalanceAmount,
    string? Notes,
    PurchaseOrderCommission? Commission,
    string? DeliveryScope = null,
    IReadOnlyList<DealZone.Application.Offers.DTOs.GovernorateRef>? DeliveryGovernorates = null,
    decimal? DeliveryCost = null,
    decimal? ItemsTotal = null,
    int? BalanceDueDays = null);

/// <summary>A party on the PO. Phone and detailed address are kept in the snapshot but only returned after confirmation.</summary>
public record PurchaseOrderParty(
    string CompanyName,
    string? Governorate,
    string? City,
    string? Address,
    string? Phone,
    string? LegalName = null);

public record PurchaseOrderLine(
    string Description,
    string? Specifications,
    decimal Quantity,
    decimal UnitPrice,
    decimal Total,
    bool IsAlternative = false,
    IReadOnlyList<DealZone.Application.Rfqs.DTOs.SpecValueDisplay>? AlternativeSpecs = null);

/// <summary>Commission line with VAT on the commission only. Present only when the Commission flag is ON and a rate is set.</summary>
public record PurchaseOrderCommission(
    decimal RatePercent,
    decimal Amount,
    decimal VatPercent,
    decimal VatAmount);

public record PurchaseOrderResponse(
    Guid Id,
    Guid DealId,
    string Number,
    string Status,
    DateTimeOffset IssuedAtUtc,
    bool ConfirmedByBuyer,
    bool ConfirmedBySupplier,
    bool Locked,
    bool ContactVisible,
    PurchaseOrderSnapshot Terms,
    IReadOnlyList<PurchaseOrderHistoryItem> PreviousNumbers);

public record PurchaseOrderHistoryItem(string Number, DateTimeOffset IssuedAtUtc, DateTimeOffset? CancelledAtUtc, string? CancellationReason);

public record ReissuePurchaseOrderRequest(string Reason);

public record PurchaseOrderPdf(byte[] Content, string FileName);
