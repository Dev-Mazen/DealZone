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
    string? CompanyType = null,
    string VerificationMethod = "None",
    string DocumentsStatus = "Pending",
    string FieldVisitStatus = "Pending");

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
    int? YearsActive = null,
    string VerificationMethod = "None",
    string DocumentsStatus = "Pending",
    string FieldVisitStatus = "Pending");

public record VerificationDecisionDto(
    Guid Id,
    string Decision,
    string? Reason,
    string ReviewedByUserEmail,
    DateTimeOffset DecidedAtUtc,
    string? ReviewedByAvatarUrl = null,
    Guid? ReviewedByUserId = null,
    string? Level = null);

/// <summary>Track: "Documents" or "FieldVisit" decides one method only; null decides every selected method.</summary>
public record RejectCompanyRequest(string Reason, string? Track = null);

public record RequestChangesRequest(string Reason, string? Track = null);

