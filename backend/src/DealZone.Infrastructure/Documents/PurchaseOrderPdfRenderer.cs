using System.Globalization;
using System.Reflection;
using DealZone.Application.Common.Localization;
using DealZone.Application.Deals.DTOs;
using QuestPDF.Drawing;
using QuestPDF.Fluent;
using QuestPDF.Helpers;
using QuestPDF.Infrastructure;

namespace DealZone.Infrastructure.Documents;

/// <summary>Thrown when no installed PDF font can draw the requested language (we never ship a broken Arabic PDF).</summary>
public sealed class PdfFontMissingException(string message, Exception? inner = null) : Exception(message, inner);

/// <summary>
/// Renders a purchase order to PDF with QuestPDF (HarfBuzz text shaping: Arabic letters are joined and RTL
/// is handled per paragraph). Labels come from the backend i18n files (po.*). Arabic pages are right-to-left.
/// </summary>
public static class PurchaseOrderPdfRenderer
{
    public const string FontFamily = "DealZonePdf";
    private static readonly object FontLock = new();
    private static readonly HashSet<string> LoadedSources = new(StringComparer.OrdinalIgnoreCase);
    private static bool _anyFontRegistered;

    static PurchaseOrderPdfRenderer()
    {
        // Community licence: free for organisations under USD 1M annual revenue (see DECISIONS_P1A.md).
        QuestPDF.Settings.License = LicenseType.Community;
        // Throw instead of drawing empty boxes when a glyph is missing.
        QuestPDF.Settings.CheckIfAllTextGlyphsAreAvailable = true;
    }

    /// <summary>Registers the embedded fonts (Documents/Fonts/*.ttf) and any .ttf in <paramref name="fontDirectory"/>, once.</summary>
    public static void EnsureFonts(string? fontDirectory)
    {
        lock (FontLock)
        {
            var assembly = typeof(PurchaseOrderPdfRenderer).Assembly;
            foreach (var name in assembly.GetManifestResourceNames().Where(n => n.EndsWith(".ttf", StringComparison.OrdinalIgnoreCase)))
            {
                if (!LoadedSources.Add("res:" + name)) continue;
                using var stream = assembly.GetManifestResourceStream(name)!;
                FontManager.RegisterFontWithCustomName(FontFamily, stream);
                _anyFontRegistered = true;
            }

            if (!string.IsNullOrWhiteSpace(fontDirectory) && Directory.Exists(fontDirectory))
            {
                foreach (var file in Directory.EnumerateFiles(fontDirectory, "*.ttf"))
                {
                    if (!LoadedSources.Add("file:" + Path.GetFullPath(file))) continue;
                    using var stream = File.OpenRead(file);
                    FontManager.RegisterFontWithCustomName(FontFamily, stream);
                    _anyFontRegistered = true;
                }
            }
        }
    }

    public static byte[] Render(
        PurchaseOrderSnapshot po,
        string language,
        bool contactVisible,
        bool confirmedByBuyer,
        bool confirmedBySupplier,
        bool cancelled)
        => Generate(() => Build(po, language, contactVisible, confirmedByBuyer, confirmedBySupplier, cancelled).GeneratePdf());

    /// <summary>Same document rendered to PNG pages (used by tests to check Arabic shaping visually).</summary>
    internal static IReadOnlyList<byte[]> RenderPreviewImages(PurchaseOrderSnapshot po, string language, bool contactVisible)
        => Generate(() => Build(po, language, contactVisible, true, false, false).GenerateImages().ToList());

    private static T Generate<T>(Func<T> generate)
    {
        try
        {
            return generate();
        }
        catch (Exception ex) when (IsGlyphProblem(ex))
        {
            throw new PdfFontMissingException("The installed PDF font can't draw this language.", ex);
        }
    }

    private static bool IsGlyphProblem(Exception ex)
    {
        for (var e = ex; e != null; e = e.InnerException)
            if (e.Message.Contains("glyph", StringComparison.OrdinalIgnoreCase) || e.GetType().Name.Contains("Glyph", StringComparison.Ordinal))
                return true;
        return false;
    }

    /// <summary>Wraps text in Unicode left-to-right isolates so "+20…", "DZ-0001" and amounts keep their order inside Arabic text.</summary>
    internal static string Ltr(string? value) => string.IsNullOrEmpty(value) ? string.Empty : "⁦" + value + "⁩";

    /// <summary>User-entered text keeps its own direction (first-strong isolate): Arabic data inside the English PDF and vice versa.</summary>
    internal static string Auto(string? value) => string.IsNullOrEmpty(value) ? string.Empty : "⁨" + value + "⁩";

    private static IDocument Build(
        PurchaseOrderSnapshot po,
        string language,
        bool contactVisible,
        bool confirmedByBuyer,
        bool confirmedBySupplier,
        bool cancelled)
    {
        var lang = BackendText.Normalize(language);
        var isAr = lang == "ar";
        var culture = CultureInfo.GetCultureInfo(isAr ? "ar-EG" : "en-US");
        string T(string key, IReadOnlyDictionary<string, string>? args = null) => BackendText.Get(key, lang, args);
        // Western digits with standard separators in both languages (as on Egyptian invoices); dates use the language's month names.
        string Money(decimal v) => Ltr(v.ToString("N2", CultureInfo.InvariantCulture)) + " " + T("po.currency." + po.Currency);
        string Num(decimal v) => Ltr(v.ToString("#,0.####", CultureInfo.InvariantCulture));
        string Date(DateTimeOffset? d) => d.HasValue ? d.Value.ToString("d MMMM yyyy", culture) : "—";

        if (isAr && !_anyFontRegistered)
            throw new PdfFontMissingException("No Arabic-capable PDF font is installed.");

        return Document.Create(container => container.Page(page =>
        {
            page.Size(PageSizes.A4);
            page.Margin(36);
            if (isAr) page.ContentFromRightToLeft();
            page.DefaultTextStyle(s => (_anyFontRegistered ? s.FontFamily(FontFamily) : s).FontSize(10).FontColor("#1E293B"));

            page.Header().Column(h =>
            {
                h.Item().Row(row =>
                {
                    row.RelativeItem().Column(c =>
                    {
                        c.Item().Text("DealZone").FontSize(18).Bold().FontColor("#06245B");
                        c.Item().Text(Ltr(T("po.slogan"))).FontSize(8).FontColor("#64748B");
                    });
                    row.RelativeItem().AlignRight().Column(c =>
                    {
                        c.Item().AlignRight().Text(T("po.title")).FontSize(16).Bold().FontColor("#06245B");
                        c.Item().AlignRight().Text(text =>
                        {
                            text.Span(T("po.number") + ": ").FontColor("#64748B");
                            text.Span(Ltr(po.Number)).Bold();
                        });
                        c.Item().AlignRight().Text(T("po.date") + ": " + Date(po.IssuedAtUtc));
                        c.Item().AlignRight().Text(text =>
                        {
                            text.Span(T("po.dealRef") + ": ").FontColor("#64748B");
                            text.Span(Ltr(po.DealNumber));
                        });
                    });
                });
                if (cancelled)
                    h.Item().PaddingTop(6).Background("#FEE2E2").Padding(6).Text(T("po.cancelledBanner")).FontColor("#B91C1C").Bold();
                h.Item().PaddingTop(8).LineHorizontal(1).LineColor("#00D9F5");
            });

            page.Content().PaddingVertical(10).Column(col =>
            {
                col.Spacing(12);

                // Parties
                col.Item().Row(row =>
                {
                    row.Spacing(12);
                    PartyBox(row.RelativeItem(), T("po.buyer"), po.Buyer);
                    PartyBox(row.RelativeItem(), T("po.supplier"), po.Supplier);
                });
                if (!contactVisible)
                    col.Item().Text(T("po.contactHidden")).FontSize(8).FontColor("#64748B");

                // Lines
                col.Item().Table(table =>
                {
                    table.ColumnsDefinition(c =>
                    {
                        c.ConstantColumn(24);
                        c.RelativeColumn(4);
                        c.RelativeColumn(1.4f);
                        c.RelativeColumn(1.8f);
                        c.RelativeColumn(2);
                    });
                    table.Header(hd =>
                    {
                        foreach (var key in new[] { "po.col.no", "po.col.item", "po.col.qty", "po.col.unitPrice", "po.col.total" })
                            hd.Cell().Background("#06245B").Padding(5).Text(T(key)).FontColor(Colors.White).Bold().FontSize(9);
                    });
                    var i = 0;
                    foreach (var line in po.Lines)
                    {
                        i++;
                        var bg = i % 2 == 0 ? "#F4F7FB" : "#FFFFFF";
                        table.Cell().Background(bg).Padding(5).Text(i.ToString(culture));
                        table.Cell().Background(bg).Padding(5).Column(c =>
                        {
                            c.Item().Text(Auto(line.Description)).Bold();
                            if (!string.IsNullOrWhiteSpace(line.Specifications))
                                c.Item().Text(Auto(line.Specifications)).FontSize(8).FontColor("#64748B");
                            if (line.IsAlternative && line.AlternativeSpecs is { Count: > 0 } alt)
                                c.Item().Text(T("po.line.alternative") + ": " + string.Join(isAr ? "، " : ", ", alt.Select(a =>
                                    (isAr ? a.LabelAr : a.LabelEn) is { Length: > 0 } label ? $"{label} {(isAr ? a.ValueAr : a.ValueEn) ?? a.Value}" : $"{a.Key} {a.Value}")))
                                    .FontSize(8).Bold().FontColor("#92400E");
                        });
                        table.Cell().Background(bg).Padding(5).Text(Num(line.Quantity));
                        table.Cell().Background(bg).Padding(5).Text(Money(line.UnitPrice));
                        table.Cell().Background(bg).Padding(5).Text(Money(line.Total));
                    }
                });

                // Totals
                col.Item().AlignRight().Width(260).Column(t =>
                {
                    if (po.DeliveryCost is { } dc && dc > 0)
                    {
                        TotalRow(t, T("po.itemsTotal"), Money(po.ItemsTotal ?? po.Total - dc));
                        TotalRow(t, T("po.deliveryCost"), Money(dc));
                    }
                    TotalRow(t, T("po.total"), Money(po.Total), bold: true);
                    if (po.Commission is { } cm)
                    {
                        TotalRow(t, T("po.commission", new Dictionary<string, string> { ["rate"] = Num(cm.RatePercent) }), Money(cm.Amount));
                        // No VAT line while the company is not VAT-registered (the VAT percent is then 0).
                        if (cm.VatPercent > 0)
                            TotalRow(t, T("po.commissionVat", new Dictionary<string, string> { ["rate"] = Num(cm.VatPercent) }), Money(cm.VatAmount));
                        t.Item().Text(T(cm.VatPercent > 0 ? "po.commissionNote" : "po.commissionNoteNoVat")).FontSize(7).FontColor("#64748B");
                    }
                });

                // Delivery terms
                col.Item().Element(e => Section(e, T("po.delivery"), c =>
                {
                    if (po.DeliveryScope is { Length: > 0 } scope)
                    {
                        // Item 13: where the chosen quote delivers, and the delivery cost.
                        if (scope == "SelectedGovernorates" && po.DeliveryGovernorates is { Count: > 0 } govs)
                            c.Item().Text(T("po.delivery.scope.SelectedGovernorates") + ": " + string.Join(isAr ? "، " : ", ", govs.Select(g => isAr ? g.NameAr : g.NameEn)));
                        else
                            c.Item().Text(T("po.delivery.scope." + scope));
                        if (scope != "WarehousePickup")
                            c.Item().Text(po.DeliveryCost is { } cost && cost > 0
                                ? T("po.delivery.cost", new Dictionary<string, string> { ["amount"] = Money(cost) })
                                : T("po.delivery.costIncluded"));
                    }
                    else if (po.ShippingIncluded.HasValue)
                        c.Item().Text(T(po.ShippingIncluded.Value ? "po.delivery.bySupplier" : "po.delivery.pickup"));
                    if (po.DeliveryLeadTimeDays.HasValue)
                        c.Item().Text(T("po.delivery.leadTime", new Dictionary<string, string> { ["days"] = po.DeliveryLeadTimeDays.Value.ToString(culture) }));
                    c.Item().Text(T("po.delivery.date") + ": " + Date(po.EstimatedDeliveryDateUtc));
                }));

                // Payment terms
                col.Item().Element(e => Section(e, T("po.payment"), c =>
                {
                    var balanceDays = po.BalanceDueDays is > 0 ? po.BalanceDueDays.Value.ToString(culture) : null;
                    var balanceArgs = new Dictionary<string, string> { ["amount"] = Money(po.BalanceAmount), ["days"] = balanceDays ?? "0" };
                    if (po.DepositPercent <= 0)
                        c.Item().Text(T(balanceDays is null ? "po.payment.allOnDelivery" : "po.payment.allAfterDelivery", balanceArgs));
                    else if (po.BalanceAmount <= 0)
                        c.Item().Text(T("po.payment.allUpfront", new Dictionary<string, string> { ["amount"] = Money(po.DepositAmount) }));
                    else
                    {
                        c.Item().Text(T("po.payment.deposit", new Dictionary<string, string> { ["percent"] = Num(po.DepositPercent), ["amount"] = Money(po.DepositAmount) }));
                        c.Item().Text(T(balanceDays is null ? "po.payment.balance" : "po.payment.balanceDays", balanceArgs));
                    }
                    if (!string.IsNullOrWhiteSpace(po.PaymentTerms))
                        c.Item().Text(T("po.payment.supplierTerms") + ": " + (DealZone.Application.Purchasing.DirectPurchaseTerms.IsStandard(po.PaymentTerms) ? T(DealZone.Application.Purchasing.DirectPurchaseTerms.StandardCode) : Auto(po.PaymentTerms)));
                    c.Item().Text(T("po.payment.direct")).FontSize(8).FontColor("#64748B");
                }));

                if (!string.IsNullOrWhiteSpace(po.Notes))
                    col.Item().Element(e => Section(e, T("po.notes"), c => c.Item().Text(Auto(po.Notes))));

                // Confirmations
                col.Item().Element(e => Section(e, T("po.confirmations"), c =>
                {
                    c.Item().Text(T("po.party.buyer") + ": " + T(confirmedByBuyer ? "po.confirmed" : "po.notConfirmed"));
                    c.Item().Text(T("po.party.supplier") + ": " + T(confirmedBySupplier ? "po.confirmed" : "po.notConfirmed"));
                    c.Item().Text(T("po.confirmationRecord")).FontSize(8).FontColor("#64748B");
                }));
            });

            page.Footer().AlignCenter().Text(text =>
            {
                text.Span(T("po.footer") + "  ").FontSize(7).FontColor("#64748B");
                text.CurrentPageNumber().FontSize(7);
                text.Span(" / ").FontSize(7);
                text.TotalPages().FontSize(7);
            });
        }));

        void PartyBox(IContainer container, string title, PurchaseOrderParty party) =>
            container.Border(1).BorderColor("#EAF4FF").Background("#F4F7FB").Padding(8).Column(c =>
            {
                c.Item().Text(title).FontSize(8).FontColor("#64748B");
                c.Item().Text(Auto(party.CompanyName)).Bold();
                var area = string.Join(isAr ? "، " : ", ", new[] { party.City, party.Governorate }.Where(s => !string.IsNullOrWhiteSpace(s)).Select(Auto));
                if (area.Length > 0) c.Item().Text(area);
                // The legal name follows the same single visibility rule as mobile/address.
                if (contactVisible && !string.IsNullOrWhiteSpace(party.LegalName) && party.LegalName != party.CompanyName)
                    c.Item().Text(T("po.legalName") + ": " + Auto(party.LegalName));
                if (contactVisible && !string.IsNullOrWhiteSpace(party.Address)) c.Item().Text(T("po.address") + ": " + Auto(party.Address));
                if (contactVisible && !string.IsNullOrWhiteSpace(party.Phone))
                    c.Item().Text(text =>
                    {
                        text.Span(T("po.phone") + ": ");
                        text.Span(Ltr(party.Phone));
                    });
            });

        static void TotalRow(ColumnDescriptor t, string label, string value, bool bold = false) =>
            t.Item().Row(r =>
            {
                var l = r.RelativeItem().Text(label);
                var v = r.AutoItem().Text(value);
                if (bold) { l.Bold(); v.Bold(); }
            });

        static void Section(IContainer container, string title, Action<ColumnDescriptor> body) =>
            container.Column(c =>
            {
                c.Item().Text(title).Bold().FontColor("#1266D6");
                c.Item().PaddingTop(3).Column(body);
            });
    }
}
