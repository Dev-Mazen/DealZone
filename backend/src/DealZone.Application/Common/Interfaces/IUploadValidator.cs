namespace DealZone.Application.Common.Interfaces;

/// <summary>Kinds of uploads. Each has its own size limit in configuration (<c>Uploads:{Kind}:MaxBytes</c>).</summary>
public enum UploadKind
{
    /// <summary>Company verification documents (commercial register, tax card, ...).</summary>
    Verification,
    /// <summary>Payment receipts, dispute evidence and the goods photo of a shipment.</summary>
    Receipt,
    /// <summary>Profile pictures.</summary>
    Avatar,
    /// <summary>Shop photos of a field visit.</summary>
    FieldVisit,
}

/// <summary>
/// P2 D-07: one place that checks an uploaded document (size limit per kind, extension, and the real type from the
/// first bytes). Limits come from configuration.
/// </summary>
public interface IUploadValidator
{
    long MaxBytes(UploadKind kind);

    /// <summary>Returns the extension and MIME type to store (PDF, JPG or PNG). Throws a coded ValidationException.</summary>
    (string Extension, string ContentType) ValidateDocument(UploadKind kind, Stream stream, string fileName, long length);
}
