namespace DealZone.Application.Companies.DTOs;

public record CreateCompanyRequest(
    string? LegalName,
    string TradeName,
    string IndustrySector,
    string City,
    string Governorate,
    string? Description,
    string? Website,
    string? TaxIdNumber,
    string? CommercialRegistrationNumber,
    string CorporateEmail,
    string CorporatePhone,
    string AddressLine1,
    string? AddressLine2,
    string? PostalCode,
    string CompanyType,
    Guid? SectorId = null,
    bool NotifyOnSectorOpen = false,
    string? MinimumOrder = null,
    bool? IssuesInvoices = null,
    int? EstablishedYear = null);

public record UpdateCompanyProfileRequest(
    string TradeName,
    string City,
    string Governorate,
    string? Description,
    string? Website,
    string? MinimumOrder = null,
    bool? IssuesInvoices = null,
    int? EstablishedYear = null);

/// <summary>Item 14: what the supplier profile shows before confirmation (level badge, MOQ, invoices, years active).</summary>
public record SupplierProfileInfo(string? VerificationLevel, string? MinimumOrder, bool? IssuesInvoices, int? YearsActive, int? EstablishedYear = null, string? IssuesInvoicesSource = null);

public record CompanyResponse(
    Guid Id,
    string LegalName,
    string TradeName,
    string IndustrySector,
    string City,
    string Governorate,
    string? Description,
    string? Website,
    string VerificationStatus,
    bool CanPerformCommercialActivities,
    DateTimeOffset CreatedAtUtc,
    string CompanyType,
    SupplierProfileInfo? Profile = null,
    Guid? SectorId = null,
    bool NotifyOnSectorOpen = false);

public record CompanyContactDetailsResponse(
    Guid CompanyId,
    string? TaxIdNumber,
    string? CommercialRegistrationNumber,
    string CorporateEmail,
    string CorporatePhone,
    string AddressLine1,
    string? AddressLine2,
    string? PostalCode,
    DateTimeOffset CreatedAtUtc,
    DateTimeOffset? LastModifiedAtUtc);

// ─── Phase B: Company Member Management DTOs ─────────────────────────────────

public record CompanyMemberResponse(
    Guid Id,
    Guid UserId,
    string Email,
    string FullName,
    string? PhoneNumber,
    string Role,
    bool IsPrimary,
    bool IsActive,
    DateTimeOffset JoinedAtUtc,
    string? AvatarUrl = null);

public record AddCompanyMemberRequest(
    string Email,
    DealZone.Domain.Companies.CompanyRole Role);

public record UpdateCompanyMemberRoleRequest(
    DealZone.Domain.Companies.CompanyRole Role);

// ─── Phase B: Supplier Directory & Public Company Profile DTOs ───────────────

public record CompanyDirectoryFilter(
    string? Search = null,
    string? IndustrySector = null,
    string? City = null,
    string? Governorate = null,
    int PageNumber = 1,
    int PageSize = 12,
    string? Sector = null);

/// <summary>LegalName is always null here: it is shown only to the parties of a confirmed PO (ContactVisibility).</summary>
public record PublicSupplierSummaryResponse(
    Guid Id,
    string TradeName,
    string? LegalName,
    string IndustrySector,
    string City,
    string Governorate,
    string? Description,
    string? Website,
    string CompanyType,
    bool IsVerified,
    decimal? AverageRating,
    int ReviewCount,
    SupplierProfileInfo? Profile = null);

/// <summary>LegalName only for the company itself or the admin; others see it after a confirmed PO.</summary>
public record PublicCompanyProfileResponse(
    Guid Id,
    string TradeName,
    string? LegalName,
    string IndustrySector,
    string City,
    string Governorate,
    string? Description,
    string? Website,
    string CompanyType,
    bool IsVerified,
    string VerificationStatus,
    decimal? AverageRating,
    int ReviewCount,
    DateTimeOffset MemberSinceUtc,
    int PublishedRfqCount = 0,
    int CompletedDealCount = 0,
    int ActiveProductCount = 0,
    List<string>? SectorsSourced = null,
    List<PublicRfqSummaryDto>? OpenPublicRfqs = null,
    SupplierProfileInfo? Profile = null,
    CompanyDisputeStats? Disputes = null);

/// <summary>Disputes the admin resolved for and against the company. Information only: no effect on ratings.</summary>
public record CompanyDisputeStats(int ResolvedInFavor, int ResolvedAgainst, int ResolvedNeutral);

public record PublicRfqSummaryDto(
    Guid Id,
    string RfqNumber,
    string Title,
    string? CategoryName,
    int ItemCount,
    DateTimeOffset ClosingDateUtc,
    DateTimeOffset CreatedAtUtc);



