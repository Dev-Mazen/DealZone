using DealZone.Application.Common.Exceptions;
using DealZone.Domain.Exceptions;
using SkiaSharp;

namespace DealZone.Infrastructure.Services;

/// <summary>
/// Re-encodes an uploaded photo: decodes the pixels, applies the EXIF orientation, shrinks very large images and
/// encodes a fresh file. Nothing but pixels survives, so EXIF, GPS, camera and author tags are gone (Law 151/2020).
/// Uses SkiaSharp (already used for avatars).
/// </summary>
internal static class PhotoImage
{
    internal const int MaxSide = 1600;

    internal static byte[] Sanitize(Stream input, string contentType)
    {
        using var buffer = new MemoryStream();
        input.CopyTo(buffer);

        using var data = SKData.CreateCopy(buffer.ToArray());
        using var codec = SKCodec.Create(data);
        if (codec == null ||
            codec.EncodedFormat is not (SKEncodedImageFormat.Jpeg or SKEncodedImageFormat.Png or SKEncodedImageFormat.Webp) ||
            codec.Info.Width is < 1 or > 8192 || codec.Info.Height is < 1 or > 8192 ||
            (long)codec.Info.Width * codec.Info.Height > 40_000_000)
            throw Invalid();

        var info = new SKImageInfo(codec.Info.Width, codec.Info.Height, SKColorType.Rgba8888, SKAlphaType.Premul);
        var bitmap = new SKBitmap(info);
        try
        {
            if (codec.GetPixels(info, bitmap.GetPixels()) != SKCodecResult.Success) throw Invalid();

            var oriented = ApplyOrigin(bitmap, codec.EncodedOrigin);
            if (!ReferenceEquals(oriented, bitmap)) { bitmap.Dispose(); bitmap = oriented; }

            var scale = Math.Min(1d, (double)MaxSide / Math.Max(bitmap.Width, bitmap.Height));
            if (scale < 1d)
            {
                var size = new SKImageInfo(Math.Max(1, (int)(bitmap.Width * scale)), Math.Max(1, (int)(bitmap.Height * scale)));
                var resized = bitmap.Resize(size, new SKSamplingOptions(SKFilterMode.Linear, SKMipmapMode.Linear)) ?? throw Invalid();
                bitmap.Dispose();
                bitmap = resized;
            }

            var format = contentType switch
            {
                "image/png" => SKEncodedImageFormat.Png,
                "image/webp" => SKEncodedImageFormat.Webp,
                _ => SKEncodedImageFormat.Jpeg,
            };
            using var encoded = bitmap.Encode(format, format == SKEncodedImageFormat.Png ? 100 : 85);
            return encoded?.ToArray() ?? throw Invalid();
        }
        finally
        {
            bitmap.Dispose();
        }
    }

    private static SKBitmap ApplyOrigin(SKBitmap src, SKEncodedOrigin origin)
    {
        if (origin is SKEncodedOrigin.TopLeft or SKEncodedOrigin.Default) return src;

        var swap = origin is SKEncodedOrigin.LeftTop or SKEncodedOrigin.RightTop or SKEncodedOrigin.RightBottom or SKEncodedOrigin.LeftBottom;
        var w = swap ? src.Height : src.Width;
        var h = swap ? src.Width : src.Height;
        var matrix = origin switch
        {
            SKEncodedOrigin.TopRight => new SKMatrix(-1, 0, w, 0, 1, 0, 0, 0, 1),
            SKEncodedOrigin.BottomRight => new SKMatrix(-1, 0, w, 0, -1, h, 0, 0, 1),
            SKEncodedOrigin.BottomLeft => new SKMatrix(1, 0, 0, 0, -1, h, 0, 0, 1),
            SKEncodedOrigin.LeftTop => new SKMatrix(0, 1, 0, 1, 0, 0, 0, 0, 1),
            SKEncodedOrigin.RightTop => new SKMatrix(0, -1, w, 1, 0, 0, 0, 0, 1),
            SKEncodedOrigin.RightBottom => new SKMatrix(0, -1, w, -1, 0, h, 0, 0, 1),
            SKEncodedOrigin.LeftBottom => new SKMatrix(0, 1, 0, -1, 0, h, 0, 0, 1),
            _ => SKMatrix.Identity,
        };

        var dst = new SKBitmap(new SKImageInfo(w, h, src.ColorType, src.AlphaType));
        using var canvas = new SKCanvas(dst);
        canvas.SetMatrix(matrix);
        canvas.DrawBitmap(src, 0, 0);
        return dst;
    }

    private static ValidationException Invalid() =>
        new("File", "The file is not a valid image.", ErrorCodes.PhotoInvalidImage);
}
