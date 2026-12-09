using DealZone.Application.Companies.DTOs;

namespace DealZone.Application.Common.Interfaces;

/// <summary>Item 14, level 2: admin field visit with the 6-point checklist (for suppliers without a commercial register).</summary>
public interface IFieldVerificationService
{
    /// <summary>The open visit (or the last completed one), or null when none exists.</summary>
    Task<FieldVisitDto?> GetAsync(Guid companyId, CancellationToken cancellationToken = default);

    /// <summary>Records (or re-records) one point with the date and the admin's name. Opens a visit if none is open.</summary>
    Task<FieldVisitDto> RecordCheckAsync(Guid companyId, RecordFieldVisitCheckRequest request, CancellationToken cancellationToken = default);

    /// <summary>Stores the shop photo (validated image, size-limited) on the open visit.</summary>
    Task<FieldVisitDto> UploadPhotoAsync(Guid companyId, Stream content, string fileName, long length, CancellationToken cancellationToken = default);

    /// <summary>All 6 points passed → the supplier is approved at level 2 (FieldVerified), logged as a verification decision.</summary>
    Task<FieldVisitDto> CompleteAsync(Guid companyId, CancellationToken cancellationToken = default);

    /// <summary>The shop photo of the latest visit, for the admin only. Null when there is none.</summary>
    Task<(Stream Content, string ContentType)?> GetPhotoAsync(Guid companyId, CancellationToken cancellationToken = default);
}
