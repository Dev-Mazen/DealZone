using System.Text;
using DealZone.Application.Deals.DTOs;
using DealZone.Infrastructure.Documents;

namespace DealZone.IntegrationTests.Orders;

/// <summary>
/// PO PDF in Arabic (RTL, joined letters) and English. Set DZ_PDF_FONT_DIR to a folder with an Arabic-capable .ttf
/// when the repo has no embedded font yet; set DZ_PDF_PREVIEW_DIR to also write PNG previews for a visual check.
/// </summary>
public class PurchaseOrderPdfTests
{
    internal static PurchaseOrderSnapshot Sample(string number = "DZ-0001") => new(
        number,
        new DateTimeOffset(2026, 12, 9, 10, 0, 0, TimeSpan.Zero),
        "DZ-DEAL-2026-0042",
        new PurchaseOrderParty("مصنع النور للملابس", "القاهرة", "مدينة نصر", "12 شارع مكرم عبيد", "+201011111111"),
        new PurchaseOrderParty("Delta Textiles", "الغربية", "المحلة الكبرى", "المنطقة الصناعية، عنبر 4", "+201022222222"),
        [
            new PurchaseOrderLine("قماش قطن 100% (Cotton poplin)", "GSM 120 · عرض 150 سم · أبيض", 2_500m, 42.5m, 106_250m),
            new PurchaseOrderLine("Polyester lining", "GSM 70 · black", 800m, 18m, 14_400m),
        ],
        120_650m,
        "EGP",
        true,
        10,
        new DateTimeOffset(2026, 12, 19, 10, 0, 0, TimeSpan.Zero),
        "30% مقدم والباقي عند الاستلام",
        30m,
        36_195m,
        84_455m,
        "الأسعار شاملة التحميل. Prices include loading.",
        null);

    private static bool HasFont()
    {
        PurchaseOrderPdfRenderer.EnsureFonts(Environment.GetEnvironmentVariable("DZ_PDF_FONT_DIR"));
        return typeof(PurchaseOrderPdfRenderer).Assembly.GetManifestResourceNames().Any(n => n.EndsWith(".ttf", StringComparison.OrdinalIgnoreCase))
            || !string.IsNullOrWhiteSpace(Environment.GetEnvironmentVariable("DZ_PDF_FONT_DIR"));
    }

    [Theory]
    [InlineData("ar")]
    [InlineData("en")]
    public void Renders_ValidPdf_InBothLanguages(string lang)
    {
        if (lang == "ar" && !HasFont()) return; // no Arabic font available in this environment (see class summary)
        PurchaseOrderPdfRenderer.EnsureFonts(Environment.GetEnvironmentVariable("DZ_PDF_FONT_DIR"));

        var pdf = PurchaseOrderPdfRenderer.Render(Sample(), lang, contactVisible: true, confirmedByBuyer: true, confirmedBySupplier: false, cancelled: false);

        Assert.True(pdf.Length > 1000);
        Assert.Equal("%PDF", Encoding.ASCII.GetString(pdf, 0, 4));
        if (string.IsNullOrWhiteSpace(Environment.GetEnvironmentVariable("DZ_PDF_FONT_DIR")))
            Assert.Contains("Cairo", Encoding.Latin1.GetString(pdf)); // the bundled brand font is embedded

        var previewDir = Environment.GetEnvironmentVariable("DZ_PDF_PREVIEW_DIR");
        if (!string.IsNullOrWhiteSpace(previewDir))
        {
            Directory.CreateDirectory(previewDir);
            File.WriteAllBytes(Path.Combine(previewDir, $"po_{lang}.pdf"), pdf);
            var pages = PurchaseOrderPdfRenderer.RenderPreviewImages(Sample(), lang, contactVisible: true);
            for (var i = 0; i < pages.Count; i++)
                File.WriteAllBytes(Path.Combine(previewDir, $"po_{lang}_p{i + 1}.png"), pages[i]);
        }
    }
}
