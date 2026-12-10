using DealZone.Application.Verification.DTOs;

namespace DealZone.Application.Admin.DTOs;

public record PendingCompanyDto(
    Guid CompanyId,
    string LegalName,
    string TradeName,
    string IndustrySector,
    string Governorate,
    string City,
    string VerificationStatus,
    int DocumentCount,
    DateTimeOffset CreatedAtUtc,
    string VerificationRoute = "Documents",
    string? CompanyType = null);

public record CompanyVerificationDetailDto(
    Guid CompanyId,
    string LegalName,
    string TradeName,
    string VerificationStatus,
    string? RejectionReason,
    IReadOnlyList<VerificationDocumentDto> Documents,
    IReadOnlyList<VerificationDecisionDto> DecisionHistory,
    string? CompanyType = null,
    string VerificationLevel = "None",
    string VerificationRoute = "Documents",
    IReadOnlyList<string>? MissingBaseDocuments = null,
    int? YearsActive = null);

public record VerificationDecisionDto(
    Guid Id,
    string Decision,
    string? Reason,
    string ReviewedByUserEmail,
    DateTimeOffset DecidedAtUtc,
    string? ReviewedByAvatarUrl = null,
    Guid? ReviewedByUserId = null,
    string? Level = null);

public record RejectCompanyRequest(string Reason);

public record RequestChangesRequest(string Reason);

