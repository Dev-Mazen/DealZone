using DealZone.Application.Common.Exceptions;
using SkiaSharp;

namespace DealZone.Infrastructure.Services;

internal static class AvatarImage
{
    internal const int MaxBytes = 5 * 1024 * 1024;

    internal static async Task<byte[]> NormalizeAsync(Stream input, CancellationToken ct)
    {
        using var buffer = new MemoryStream();
        var chunk = new byte[64 * 1024];
        int count;
        while ((count = await input.ReadAsync(chunk, ct)) != 0)
        {
            if (buffer.Length + count > MaxBytes)
                throw new ValidationException("avatar", "Profile picture must be at most 5 MB.");
            buffer.Write(chunk, 0, count);
        }

        using var data = SKData.CreateCopy(buffer.ToArray());
        using var codec = SKCodec.Create(data);
        if (codec == null ||
            codec.EncodedFormat is not (SKEncodedImageFormat.Jpeg or SKEncodedImageFormat.Png or SKEncodedImageFormat.Webp) ||
            codec.Info.Width is < 1 or > 4096 || codec.Info.Height is < 1 or > 4096 ||
            (long)codec.Info.Width * codec.Info.Height > 12_000_000)
            throw InvalidImage();

        var info = new SKImageInfo(codec.Info.Width, codec.Info.Height, SKColorType.Rgba8888, SKAlphaType.Premul);
        using var bitmap = new SKBitmap(info);
        if (codec.GetPixels(info, bitmap.GetPixels()) != SKCodecResult.Success)
            throw InvalidImage();

        var scale = Math.Min(1d, 384d / Math.Max(info.Width, info.Height));
        var size = new SKImageInfo(Math.Max(1, (int)(info.Width * scale)), Math.Max(1, (int)(info.Height * scale)));
        using var resized = bitmap.Resize(size, new SKSamplingOptions(SKFilterMode.Linear, SKMipmapMode.Linear));
        if (resized == null) throw InvalidImage();
        using var encoded = resized.Encode(SKEncodedImageFormat.Webp, 85);
        return encoded?.ToArray() ?? throw InvalidImage();
    }

    private static ValidationException InvalidImage() =>
        new("avatar", "Choose a valid JPEG, PNG, or WebP image within 4096 pixels per side and 12 megapixels.");
}
