using DealZone.Application.Common.Exceptions;
using DealZone.Application.Common.Interfaces;
using DealZone.Domain.Exceptions;
using DealZone.Infrastructure.Options;
using DealZone.Infrastructure.Services;
using Microsoft.Extensions.Options;
using Xunit;

namespace DealZone.IntegrationTests.Uploads;

/// <summary>P2 D-07: one validator, a limit per kind from configuration, the same limits the site always had.</summary>
public class UploadValidatorTests
{
    private static readonly byte[] Png = [0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A, 1, 2];
    private static readonly byte[] Pdf = [0x25, 0x50, 0x44, 0x46, 0x2D, 1, 2, 3];
    private static readonly byte[] Exe = [0x4D, 0x5A, 0x90, 0x00, 1, 2, 3, 4];

    private static UploadValidator Validator(UploadSettings? s = null) => new(Options.Create(s ?? new UploadSettings()));
    private static string CodeOf(Action act) => Assert.IsType<ValidationException>(Record.Exception(act)).ErrorCodes.Values.SelectMany(c => c).Single();

    [Fact]
    public void DefaultLimits_AreTheOnesTheSiteAlwaysHad()
    {
        var v = Validator();
        Assert.Equal(10 * 1024 * 1024, v.MaxBytes(UploadKind.Verification));
        Assert.Equal(5 * 1024 * 1024, v.MaxBytes(UploadKind.Receipt));
        Assert.Equal(5 * 1024 * 1024, v.MaxBytes(UploadKind.Avatar));
        Assert.Equal(5 * 1024 * 1024, v.MaxBytes(UploadKind.FieldVisit));
        Assert.Equal(10 * 1024 * 1024, new UploadSettings().RequestLimitBytes);
    }

    [Fact]
    public void EachKindHasItsOwnLimit_FromConfiguration()
    {
        var v = Validator(new UploadSettings { Verification = new UploadLimit { MaxBytes = 100 }, Receipt = new UploadLimit { MaxBytes = 20 } });

        Assert.Equal((".png", "image/png"), v.ValidateDocument(UploadKind.Verification, new MemoryStream(Png), "a.png", 50));
        Assert.Equal(ErrorCodes.ReceiptFileTooLarge, CodeOf(() => v.ValidateDocument(UploadKind.Receipt, new MemoryStream(Png), "a.png", 50)));
    }

    [Fact]
    public void RealContentDecides_NotTheNameOrTheClientType()
    {
        var v = Validator();
        Assert.Equal((".pdf", "application/pdf"), v.ValidateDocument(UploadKind.Verification, new MemoryStream(Pdf), "x.pdf", Pdf.Length));
        Assert.Equal(ErrorCodes.ReceiptFileType, CodeOf(() => v.ValidateDocument(UploadKind.Verification, new MemoryStream(Exe), "x.pdf", Exe.Length)));
        Assert.Equal(ErrorCodes.ReceiptFileType, CodeOf(() => v.ValidateDocument(UploadKind.Receipt, new MemoryStream(Png), "x.pdf", Png.Length)));
        Assert.Equal(ErrorCodes.ReceiptFileType, CodeOf(() => v.ValidateDocument(UploadKind.Receipt, new MemoryStream(Png), "x.exe", Png.Length)));
        Assert.Equal(ErrorCodes.ReceiptFileRequired, CodeOf(() => v.ValidateDocument(UploadKind.Receipt, new MemoryStream(), "x.png", 0)));
    }
}
