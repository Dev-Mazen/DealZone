namespace DealZone.Application.Companies.DTOs;

/// <summary>
/// Record one checklist point of a field visit. <c>Point</c> is the <see cref="DealZone.Domain.Companies.FieldVisitPoint"/> name.
/// Value: years (YearsActive), 3 business names one per line (CustomerReferences), optional note (Sample).
/// IssuesInvoices: the answer for the Invoices point. OwnerIdentity takes no value: only "seen and the name matches".
/// Latitude/Longitude: for ShopPhotoGps (the photo is uploaded separately).
/// </summary>
public record RecordFieldVisitCheckRequest(
    string Point,
    bool Passed,
    string? Value = null,
    bool? IssuesInvoices = null,
    decimal? Latitude = null,
    decimal? Longitude = null);

public record FieldVisitCheckDto(string Point, bool Passed, string? Value, DateTimeOffset CheckedAtUtc, string CheckedByName);

public record FieldVisitDto(
    Guid Id,
    Guid CompanyId,
    string Status,
    DateTimeOffset StartedAtUtc,
    DateTimeOffset? CompletedAtUtc,
    bool HasPhoto,
    decimal? Latitude,
    decimal? Longitude,
    IReadOnlyList<FieldVisitCheckDto> Checks,
    IReadOnlyList<string> MissingPoints,
    string VerificationLevel);
