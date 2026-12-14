namespace DealZone.Application.Verification.DTOs;

public record UploadDocumentResponse(
    Guid DocumentId,
    string DocumentType,
    string FileName,
    long FileSizeBytes,
    string Status,
    DateTimeOffset UploadedAtUtc);

/// <summary>
/// Route: "Documents" (both CR and tax card uploaded) or "FieldVisit" (one or none, suppliers only).
/// Level: the current badge level ("None", "Documents", "FieldVerified"). MissingBaseDocuments: CR / tax card not yet uploaded.
/// </summary>
public record VerificationStatusResponse(
    string CompanyVerificationStatus,
    IReadOnlyList<VerificationDocumentDto> Documents,
    string VerificationRoute = "Documents",
    string VerificationLevel = "None",
    IReadOnlyList<string>? MissingBaseDocuments = null,
    string VerificationMethod = "None",
    string DocumentsStatus = "Pending",
    string FieldVisitStatus = "Pending");

/// <summary>Method: "Documents", "FieldVisit" or "Both". Null keeps the older rule (derived from the uploaded documents).</summary>
public record SubmitVerificationRequest(string? Method);

public record VerificationDocumentDto(
    Guid Id,
    string DocumentType,
    string FileName,
    long FileSizeBytes,
    string ContentType,
    string Status,
    string? RejectionReason,
    DateTimeOffset UploadedAtUtc,
    bool FileMissing = false);

