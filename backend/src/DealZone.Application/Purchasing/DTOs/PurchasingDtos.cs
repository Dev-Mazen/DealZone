namespace DealZone.Application.Purchasing.DTOs;

public record CreateDirectPurchaseRequest(
    Guid CatalogProductId,
    decimal Quantity,
    string? DeliveryAddress = null,
    string? Notes = null,
    string? ClientRequestId = null);

/// <summary>Supplier's answer to a direct order: confirm as listed (UnitPrice null or equal) or confirm with a new unit price.</summary>
public record SupplierOrderResponseRequest(decimal? UnitPrice = null, string? Note = null);

/// <summary>Supplier declines (unavailable) or buyer withdraws / rejects the new price. Reason is required.</summary>
public record DeclineDirectOrderRequest(string Reason);

public record DirectPurchaseResponse(
    Guid Id,
    string PurchaseNumber,
    Guid BuyerCompanyId,
    string BuyerCompanyName,
    Guid SupplierCompanyId,
    string SupplierCompanyName,
    Guid CatalogProductId,
    string Sku,
    string ProductNameAr,
    string ProductNameEn,
    string MaterialCode,
    string MaterialNameAr,
    string MaterialNameEn,
    string UnitCode,
    string UnitNameAr,
    string UnitNameEn,
    decimal Quantity,
    decimal UnitPrice,
    decimal Subtotal,
    decimal VatRate,
    decimal VatAmount,
    decimal TotalPrice,
    string Currency,
    int DeliveryLeadTimeDays,
    DateTimeOffset? EstimatedDeliveryDateUtc,
    string? DeliveryAddress,
    string? Notes,
    string Status,
    Guid? DealId,
    string? DealNumber,
    DateTimeOffset CreatedAtUtc,
    string? OrderStatus = null,
    decimal? ListedUnitPrice = null,
    string? SupplierResponseNote = null);

public record DirectPurchaseFilter(
    string? Status = null,
    int PageNumber = 1,
    int PageSize = 20);

public record DirectPurchaseItemSnapshot(
    Guid CatalogProductId,
    string Sku,
    string ProductNameAr,
    string ProductNameEn,
    Guid? MaterialId,
    string MaterialCode,
    string MaterialNameAr,
    string MaterialNameEn,
    string UnitCode,
    string UnitNameAr,
    string UnitNameEn,
    string CategoryCode,
    decimal Quantity,
    decimal UnitPrice,
    decimal Subtotal,
    decimal VatRate,
    decimal VatAmount,
    decimal TotalPrice,
    string Currency,
    int DeliveryLeadTimeDays,
    DateTimeOffset CreatedAtUtc);
