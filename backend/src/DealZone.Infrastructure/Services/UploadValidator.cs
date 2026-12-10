using DealZone.Application.Common.Exceptions;
using DealZone.Application.Common.Interfaces;
using DealZone.Domain.Exceptions;
using DealZone.Infrastructure.Options;
using Microsoft.Extensions.Options;

namespace DealZone.Infrastructure.Services;

/// <inheritdoc cref="IUploadValidator"/>
public class UploadValidator : IUploadValidator
{
    // Real file type from the first bytes; the client's extension and content type are not trusted.
    private static readonly (byte[] Signature, string Extension, string ContentType)[] FileSignatures =
    [
        ([0x25, 0x50, 0x44, 0x46], ".pdf", "application/pdf"),
        ([0xFF, 0xD8, 0xFF], ".jpg", "image/jpeg"),
        ([0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A], ".png", "image/png"),
    ];

    private static readonly HashSet<string> AllowedExtensions =
        new(StringComparer.OrdinalIgnoreCase) { ".pdf", ".jpg", ".jpeg", ".png" };

    private readonly UploadSettings _settings;

    public UploadValidator(IOptions<UploadSettings> settings) => _settings = settings.Value;

    public long MaxBytes(UploadKind kind) => kind switch
    {
        UploadKind.Verification => _settings.Verification.MaxBytes,
        UploadKind.Receipt => _settings.Receipt.MaxBytes,
        UploadKind.Avatar => _settings.Avatar.MaxBytes,
        UploadKind.FieldVisit => _settings.FieldVisit.MaxBytes,
        _ => throw new ArgumentOutOfRangeException(nameof(kind)),
    };

    public (string Extension, string ContentType) ValidateDocument(UploadKind kind, Stream stream, string fileName, long length)
    {
        var maxBytes = MaxBytes(kind);
        if (length <= 0)
            throw new ValidationException("File", "A file is required.", ErrorCodes.ReceiptFileRequired);

        if (length > maxBytes)
            throw new ValidationException("File", $"The file must not exceed {maxBytes / 1024 / 1024} MB.", ErrorCodes.ReceiptFileTooLarge);

        var claimedExtension = Path.GetExtension(fileName ?? string.Empty);
        if (!AllowedExtensions.Contains(claimedExtension))
            throw new ValidationException("File", "Only images (JPG, PNG) or PDF are allowed.", ErrorCodes.ReceiptFileType);

        if (!stream.CanSeek)
            throw new ValidationException("File", "The file stream must be seekable.", ErrorCodes.ReceiptFileType);

        stream.Position = 0;
        var buffer = new byte[8];
        var read = stream.Read(buffer, 0, buffer.Length);
        stream.Position = 0;

        foreach (var (signature, extension, contentType) in FileSignatures)
        {
            if (read >= signature.Length && buffer.AsSpan(0, signature.Length).SequenceEqual(signature))
            {
                var claimedIsPdf = claimedExtension.Equals(".pdf", StringComparison.OrdinalIgnoreCase);
                if (claimedIsPdf != (extension == ".pdf"))
                    break; // e.g. an image renamed to .pdf, or a PDF renamed to .jpg
                return (extension, contentType);
            }
        }

        throw new ValidationException("File", "The file content is not a JPG, PNG or PDF.", ErrorCodes.ReceiptFileType);
    }
}
