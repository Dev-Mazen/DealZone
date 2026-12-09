# PDF fonts

Any `.ttf` placed in this folder is embedded into `DealZone.Infrastructure` and used by the purchase-order PDF
(`PurchaseOrderPdfRenderer`), so the PDF looks the same on any server (Windows or Azure Linux).

**Expected:** the brand fonts, licensed under the SIL Open Font License (OFL), which allows bundling:

- `Cairo-Regular.ttf`, `Cairo-Bold.ttf` (Arabic + Latin), from the official Google Fonts repository (`ofl/cairo`).

Until a font with Arabic glyphs is here (or configured with `PurchaseOrders:FontDirectory`), the **Arabic** PDF
is refused with error code `pdf.fontMissing` instead of being rendered with broken or missing letters.
The English PDF still works (QuestPDF's bundled Lato).

Never commit fonts whose licence doesn't allow redistribution (for example, Windows system fonts).
