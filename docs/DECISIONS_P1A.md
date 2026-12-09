# P1-A decisions (branch `feat/p1-a`)

Each line is a decision I made myself and why. When I wasn't sure, I picked the safest option: narrowest permissions and the smallest DB change.

## Cleanup 1: bilingual review of P0
- **Bug found:** the helper script I used in P0 to add i18n keys never wrote the Arabic table, because the English keys were already present. All P0 keys were therefore English-only in Arabic mode: the missing-file warning, `phone.*`, "Request order", the negotiation notes messages and the missing-phone banner. Fixed, and the new parity test now catches this.
- **API errors:** the API returns a stable `code` (and `errorCodes` per field for validation) in ProblemDetails. The frontend translates by code, and the code is the i18n key. The English `detail` stays as a fallback. Reason: one mechanism for all errors without changing every message on the server.
- **Server-side texts** (notifications now, PDFs and emails later) live in `DealZone.Application/Common/Localization/Texts/backend_en.json` and `backend_ar.json`, with a test that keys and placeholders match. The files are named `_ar`/`_en` (not `.ar.json`) because MSBuild treats `.ar` as a culture and moves the file into a satellite assembly.
- **Notifications:** new rows store `TemplateKey` and `TemplateArgsJson` (additive migration `AddNotificationTemplates`, two nullable columns). The API renders them in the request language (`Accept-Language`, which the frontend already sends). Old rows keep their stored text. Reason: you see a notification in the language you're browsing in, not the language it was created in.
- The P0 RFQ routing notifications were moved to templates. The other older notifications (about 40 calls, mixed Arabic/English) are listed under "Deferred". Deal-related ones move as part of items 8–11.
- Inline `isAr ? '…' : '…'` texts added in P0 were moved to i18n (7 texts). Older ternaries across the site were left alone because they're outside the scope of the P0 review (see "Deferred").
- Added 46 Arabic translations for old `rfq.*` keys that were English-only.

## Cleanup 2: Arabic category description encoding
- **Cause:** `DealZone_Production_Baseline_Seed.sql` was UTF-8 without a BOM, so sqlcmd/SSMS read it as Windows-1252. `CatalogSeeder` overwrote `NameAr` on startup but not `DescriptionAr`, which is why the names were fine and the descriptions were broken.
- **Fix:** the file is now UTF-8 with a BOM and sets `QUOTED_IDENTIFIER ON` (it was also failing under sqlcmd because of a filtered index). Re-running it repairs production (MERGE updates matched rows). `CatalogSeeder` repairs broken text from `MarketplaceCategories` (the same source), and only when the text really is broken.
- I didn't write a separate EF migration. The source for the text is the seed itself, and a migration would copy the Arabic text into a second place. Verified on an isolated copy of the DB.
- The main dev DB (`DealZoneDb_Dev`) is still broken. It gets repaired automatically the first time the API runs in Development (the seeder). I didn't run anything against it.

## Deferred
- About 40 older notifications are stored as fixed text (mixed Arabic/English) in Offer, Shipping, Admin, Review and Verification. They should move to `LocalizedText` the same way.
- Inline `isAr ? … : …` texts across older pages should move to i18n gradually.
- Email notifications (when a quote arrives / the status changes) don't exist in the code yet.
