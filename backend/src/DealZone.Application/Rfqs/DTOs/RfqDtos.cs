namespace DealZone.Application.Rfqs.DTOs;

public record CreateRfqItemRequest(
    Guid CategoryId,
    Guid? MaterialId,
    string MaterialName,
    string? Specifications,
    decimal Quantity,
    Guid? UnitOfMeasureId,
    decimal? TargetPricePerUnit = null,
    string? Notes = null,
    IReadOnlyDictionary<string, string>? SpecValues = null);

public record CreateRfqRequest(
    string Title,
    string? Description,
    Guid? TargetCategoryId,
    string DeliveryGovernorate,
    string DeliveryCity,
    string? DeliveryAddress,
    DateTimeOffset ClosingDateUtc,
    DateTimeOffset? RequiredDeliveryDateUtc,
    decimal? TargetBudget,
    string? Currency,
    string? Notes,
    bool PublishImmediately,
    IReadOnlyList<CreateRfqItemRequest> Items,
    Guid? TargetSupplierCompanyId = null);

public record UpdateRfqItemRequest(
    Guid? Id,
    Guid CategoryId,
    Guid? MaterialId,
    string MaterialName,
    string? Specifications,
    decimal Quantity,
    Guid? UnitOfMeasureId,
    decimal? TargetPricePerUnit = null,
    string? Notes = null,
    IReadOnlyDictionary<string, string>? SpecValues = null);

public record UpdateRfqRequest(
    string Title,
    string? Description,
    Guid? TargetCategoryId,
    string DeliveryGovernorate,
    string DeliveryCity,
    string? DeliveryAddress,
    DateTimeOffset ClosingDateUtc,
    DateTimeOffset? RequiredDeliveryDateUtc,
    decimal? TargetBudget,
    string? Currency,
    string? Notes,
    IReadOnlyList<UpdateRfqItemRequest>? Items = null);

public record RfqItemResponse(
    Guid Id,
    int LineNumber,
    Guid CategoryId,
    string CategoryNameAr,
    string CategoryNameEn,
    Guid? MaterialId,
    string? MaterialCode,
    string MaterialName,
    string Specifications,
    decimal Quantity,
    Guid? UnitOfMeasureId,
    string UnitCode,
    string UnitNameAr,
    string UnitNameEn,
    decimal? TargetPricePerUnit,
    string? Notes,
    IReadOnlyDictionary<string, string>? SpecValues = null,
    IReadOnlyList<SpecValueDisplay>? SpecDisplay = null);

/// <summary>
/// A stored spec value with its labels in both languages, resolved from the sector template whatever the
/// sector's open state. Labels are null when the template no longer has the field (the UI shows a generic label).
/// </summary>
public record SpecValueDisplay(string Key, string? LabelEn, string? LabelAr, string Value, string? ValueEn, string? ValueAr);

public record RfqDetailResponse(
    Guid Id,
    string RfqNumber,
    Guid BuyerCompanyId,
    string BuyerCompanyName,
    string BuyerGovernorate,
    string BuyerCity,
    string Title,
    string? Description,
    string Status,
    Guid? TargetCategoryId,
    string? TargetCategoryNameAr,
    string? TargetCategoryNameEn,
    string DeliveryGovernorate,
    string DeliveryCity,
    string DeliveryAddress,
    DateTimeOffset? RequiredDeliveryDateUtc,
    DateTimeOffset ClosingDateUtc,
    DateTimeOffset? PublishedAtUtc,
    decimal? TargetBudget,
    string Currency,
    string? Notes,
    DateTimeOffset CreatedAtUtc,
    bool IsOwner,
    IReadOnlyList<RfqItemResponse> Items,
    decimal? LowestActiveOfferAmount = null,
    int ActiveOffersCount = 0,
    Guid? AwardedOfferId = null,
    string? AwardRationale = null,
    Guid? TargetSupplierCompanyId = null,
    string? TargetSupplierCompanyName = null,
    string? OrderStatus = null,
    bool SectorClosed = false,
    string? DisplayStatus = null);

public record RfqSummaryResponse(
    Guid Id,
    string RfqNumber,
    Guid BuyerCompanyId,
    string BuyerCompanyName,
    string BuyerGovernorate,
    string BuyerCity,
    string Title,
    string Status,
    Guid? TargetCategoryId,
    string? TargetCategoryNameAr,
    string? TargetCategoryNameEn,
    string DeliveryGovernorate,
    string DeliveryCity,
    int ItemCount,
    DateTimeOffset ClosingDateUtc,
    DateTimeOffset? PublishedAtUtc,
    DateTimeOffset CreatedAtUtc,
    Guid? TargetSupplierCompanyId = null,
    string? DisplayStatus = null);

/// <summary>Buyer's answer after the sector opened: "I still need it". The new closing date is optional (days from now).</summary>
public record ConfirmWaitingDemandRequest(int? ClosingDays = null);

public record RfqDiscoveryFilter(
    Guid? CategoryId = null,
    Guid? MaterialId = null,
    string? Governorate = null,
    string? City = null,
    string? SearchTerm = null,
    DateTimeOffset? ClosingBeforeUtc = null,
    int PageNumber = 1,
    int PageSize = 20,
    string? SortBy = null,
    bool SortDescending = false);

public record MyRfqFilter(
    string? Status = null,
    Guid? CategoryId = null,
    string? SearchTerm = null,
    int PageNumber = 1,
    int PageSize = 20,
    string? SortBy = null,
    bool SortDescending = false);


public record NoAwardRfqRequest(string? Reason = null);
