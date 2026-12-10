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
        UploadKind.RfqPhoto => _settings.RfqPhoto.MaxBytes,
        UploadKind.OfferPhoto => _settings.OfferPhoto.MaxBytes,
        UploadKind.ProductImage => _settings.ProductImage.MaxBytes,
        UploadKind.CompanyPhoto => _settings.CompanyPhoto.MaxBytes,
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

    public int MaxCount(UploadKind kind) => kind switch
    {
        UploadKind.RfqPhoto => _settings.RfqPhoto.MaxCount,
        UploadKind.OfferPhoto => _settings.OfferPhoto.MaxCount,
        UploadKind.ProductImage => _settings.ProductImage.MaxCount,
        UploadKind.CompanyPhoto => _settings.CompanyPhoto.MaxCount,
        _ => 0,
    };

    private static readonly HashSet<string> AllowedImageExtensions =
        new(StringComparer.OrdinalIgnoreCase) { ".jpg", ".jpeg", ".png", ".webp" };

    public (string Extension, string ContentType) ValidateImage(UploadKind kind, Stream stream, string fileName, long length)
    {
        var maxBytes = MaxBytes(kind);
        if (length <= 0)
            throw new ValidationException("File", "A photo is required.", ErrorCodes.PhotoFileRequired);

        if (length > maxBytes)
            throw new ValidationException("File", $"The photo must not exceed {maxBytes / 1024 / 1024} MB.", ErrorCodes.PhotoFileTooLarge);

        if (!AllowedImageExtensions.Contains(Path.GetExtension(fileName ?? string.Empty)) || !stream.CanSeek)
            throw new ValidationException("File", "Only JPG, PNG or WebP images are allowed.", ErrorCodes.PhotoFileType);

        stream.Position = 0;
        var buffer = new byte[12];
        var read = stream.Read(buffer, 0, buffer.Length);
        stream.Position = 0;

        if (read >= 3 && buffer[0] == 0xFF && buffer[1] == 0xD8 && buffer[2] == 0xFF) return (".jpg", "image/jpeg");
        if (read >= 8 && buffer.AsSpan(0, 8).SequenceEqual(new byte[] { 0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A })) return (".png", "image/png");
        if (read >= 12 && buffer.AsSpan(0, 4).SequenceEqual("RIFF"u8) && buffer.AsSpan(8, 4).SequenceEqual("WEBP"u8)) return (".webp", "image/webp");

        throw new ValidationException("File", "The file content is not a JPG, PNG or WebP image.", ErrorCodes.PhotoFileType);
    }
}
