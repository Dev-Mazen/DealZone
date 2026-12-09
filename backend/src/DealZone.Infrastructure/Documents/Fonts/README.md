# PDF fonts

Any `.ttf` placed in this folder is embedded into `DealZone.Infrastructure` and used by the purchase-order PDF
(`PurchaseOrderPdfRenderer`), so the PDF looks the same on any server (Windows or Azure Linux).

## Bundled: Cairo (brand font, Arabic + Latin)

- `Cairo-Regular.ttf` (weight 400) and `Cairo-Bold.ttf` (weight 700).
- Licence: SIL Open Font License 1.1, see `OFL.txt` (bundling and redistribution allowed; the font itself must
  not be sold on its own). Copyright 2009 The Cairo Project Authors.
- Source: the official Google Fonts repository, `ofl/cairo/Cairo[slnt,wght].ttf`
  (git blob `25641b1c828857698457bcd9f5a102616b4e8033`, 599,548 bytes). Upstream now ships only this
  variable font, so the two static files were instanced from it with fontTools `varLib.instancer`
  (`wght=400` / `wght=700`, `slnt=0`, names updated). No glyphs were changed.

To update: download the variable font again from the same place and re-run the instancer with the same settings.

If no font with Arabic glyphs is available (here or in `PurchaseOrders:FontDirectory`), the **Arabic** PDF
is refused with error code `pdf.fontMissing` instead of being rendered with broken or missing letters.

Never commit fonts whose licence doesn't allow redistribution (for example, Windows system fonts).
