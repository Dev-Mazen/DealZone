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

## Item 8: unified order statuses
- **One enum** `OrderStatus` (Domain/Deals/DealEnums.cs): AwaitingQuotes(10), QuotesReceived(20), Confirmed(30), DepositPaid(40), Delivered(50), Completed(60), Rated(70), Disputed(80), Cancelled(90), Legacy(99). Numeric gaps leave room for future statuses without renumbering.
- AwaitingQuotes and QuotesReceived belong to the RFQ phase (a deal doesn't exist yet). The RFQ detail API returns `orderStatus`, computed from the RFQ state and the number of active quotes, so the same names show there too.
- **Confirmed = the buyer accepted a quote** (the deal is created). The PO confirmation by both parties is a separate flag (`IsPurchaseOrderConfirmed`, from the two existing confirmation columns). Contact details, shipments and the deposit receipt unlock only after both confirm. Reason: the order stays "Confirmed" until both click "I confirm the PO", exactly as requested, and no new status was invented.
- **Transitions table** (`OrderStatusTransitions.Table`): who may make each step. Anything outside the table returns 409 with code `order.invalidTransition`.

| From → To | Who |
|---|---|
| Confirmed → DepositPaid | Supplier (confirms the deposit receipt; item 9) |
| DepositPaid → Delivered | Buyer ("received and matches spec") |
| Delivered → Completed | Supplier (confirms the balance receipt; item 9) |
| Completed → Rated | System (after both ratings) |
| Confirmed / DepositPaid → Cancelled | Buyer, Supplier (existing mutual-cancel rules), Admin |
| Delivered → Cancelled | Admin only |
| Confirmed … Completed → Disputed | Buyer, Supplier |
| Disputed → previous status or Cancelled | Admin (dispute resolution) |
| Legacy → Confirmed … Completed / Cancelled | Admin |

- **History:** new table `OrderStatusHistory` (who, actor type, from, to, note, when). Every transition and PO confirmation writes a row. The order page shows it as a timeline.
- **Old "Start fulfillment" step** (InProgress) doesn't exist in the new list. The endpoint stays and returns 409, so old clients get a clear message. Shipments are allowed after the PO is confirmed (Confirmed or DepositPaid) and no longer change the order status.
- **Direct purchase** no longer auto-confirms the buyer's side of the PO. Both parties confirm, like an RFQ deal.
- **Disputes** are allowed only after Confirmed (Confirmed through Completed), as in CLAUDE.md.
- **Status names** come only from i18n (`orderStatus.*` in the frontend, the same keys in backend_ar/en.json for notifications). `OrderStatusBadge` is the one component that renders them; `statusMeta('deal', …)` now returns the same text.
- **Notification** on every status change: "notif.orderStatusChanged" (in-site, rendered in the reader's language). Email doesn't exist yet (see Deferred).

### Mapping of old values (migration `UnifyOrderStatuses`)
| Old value | Old name | New status | Note |
|---|---|---|---|
| 0 | AwaitingConfirmation | Confirmed (30) | the quote was accepted; PO flags unchanged |
| 1 | Confirmed | Confirmed (30) | both sides had confirmed → PO confirmed |
| 2 | InProgress | **Legacy (99)** | no clear counterpart: we don't know whether the deposit was paid. Not guessed. |
| 3 | Disputed | Disputed (80) | previous status mapped with the same table |
| 4 | Completed | Completed (60) | not inferred as Rated |
| 5 | Cancelled | Cancelled (90) | |

- The old value is kept in a new nullable column `Deals.LegacyStatusCode`, and every deal gets one history row with note `migrated:N`. `Down` restores the exact old values from that column. Tested on the isolated copy `DealZoneDb_P1Test` (up → down → up).
- **Result on the isolated copy:** 7 Confirmed, 3 Completed, 1 Disputed, 1 Cancelled, **1 Legacy: `DZ-DEAL-2026-0042`**. The disputed deal `DZ-DEAL-2026-0035` had InProgress as its previous status, so after the dispute it goes back to Legacy. Both need the admin to move them to the right status (`POST /api/deals/{id}/admin-status`).

## Item 9: payment receipts (the platform never holds money)
- **New table `PaymentReceipts`** (additive migration `AddPaymentReceipts`, with a Down; tested up → down → up on `DealZoneDb_P1Test`; deal data unchanged). FK to the deal is `Restrict`: financial records are never deleted with the deal.
- **Flow:** after both parties confirm the PO, the buyer uploads the deposit receipt. The supplier either clicks "I received the deposit" (→ DepositPaid) or "Not received" with a reason (5–500 characters; the buyer is notified and can upload again). After Delivered, the same flow for the balance (→ Completed). Only one receipt per step can wait for an answer at a time.
- **Who:** upload by buyer Owner/Admin/ProcurementManager; answer by supplier Owner/Admin/SalesManager; viewing and download by the two parties and the admin. Another company gets 404 (we don't reveal that the order exists).
- **Amounts are computed from the PO total.** Deposit = total × `Payments:DepositPercent` (default 30, clamped to 1–100), rounded to piasters; balance = total − deposit. The buyer types the amount they actually paid (more than 0, at most the total). If it differs from the expected amount, the supplier sees both. It isn't blocked because a partial payment is possible.
- **InstaPay limits** come from settings (`Payments:InstaPayPerTransactionLimit` 70,000 and `InstaPayDailyLimit` 120,000). The helper text shows when the amount is above the per-transaction limit; nothing is blocked.
- **Files:** image (JPG/PNG) or PDF only, max 5 MB (`Payments:MaxReceiptSizeBytes`). The real type is checked from the first bytes (magic bytes). An image renamed to .pdf, or an .exe renamed to .png, is rejected. The stored content type comes from the check, never from the browser. Files are stored in the existing private folder (`FileStorage:RootPath`, outside wwwroot) under `{buyerCompanyId}/payment-receipts/`, and are served only through `GET /api/v1/deals/{id}/receipts/{rid}/file` after the permission check (with `nosniff`). If the DB save fails, the file is deleted so no orphan is left.
- **No card or account numbers:** the form asks only for the transaction number (optional, max 64, letters/digits/`-_/#.`), with a hint not to enter a card or account number. I did **not** add automatic card-number detection: transfer references are often 13–19 digits, and blocking them would annoy real users.
- **Payment methods** (InstaPay, bank transfer, cheque, cash with a signed receipt, other) are an enum stored as int, so new ones need no migration. They are information only.
- **Direct "Complete" button:** an order completes when the supplier confirms the balance receipt. The old `/complete` step now works only when nothing is left to pay (deposit = 100%); otherwise it returns 409 `receipt.balanceRequired`.
- **Bilingual:** all texts, error codes (`receipt.*`) and notifications (`notif.receiptUploaded`, `notif.receiptNotReceived`) in AR/EN. The amount is parsed with the invariant culture so the server language doesn't change its meaning.
- **Gap found (not built):** CLAUDE.md says each quote has its own "Deposit %", but the quote form and the `Offer` table have no such field. For now the percent comes from the setting for all orders. A per-quote deposit % needs a decision (see the summary).

## Item 10: numbered purchase order (DZ-0001…) and PDF
- **New tables** `PurchaseOrders` and `DocumentCounters` (additive migration `AddPurchaseOrders`, with a Down; tested up → down → up on `DealZoneDb_P1Test`).
- **Numbering:** a `DocumentCounters` row ("PurchaseOrder") is incremented with an optimistic concurrency check (`UPDATE … WHERE Value = @old`) in the **same save, and therefore the same transaction,** as the new PO. Unique indexes on `Number` and `Sequence`, plus a filtered unique index "one active PO per deal", are a second guard. On a race the request retries. A test issues 6 POs in parallel and gets DZ-0001…DZ-0006 with no duplicates or gaps.
- The prefix and padding are settings (`PurchaseOrders:NumberPrefix` = "DZ-", `NumberPadding` = 4). The number keeps growing after DZ-9999 (DZ-10000).
- **When it is issued:** the first time either party opens the PO or clicks "I confirm the purchase order". This also covers existing deals with no code at deal creation. No PO for Cancelled / Legacy orders.
- **Immutable:** the terms are a JSON snapshot taken at issue and are never edited. `ConfirmedAtUtc` is stamped on the PO when both confirm. A change means the admin cancels it and issues a new number (`POST …/purchase-order/reissue` with a reason). This is allowed only before the deposit is confirmed, because after money moves the PO is the record of that payment. Reissue resets both confirmations, and contact details lock again until they confirm the new number. The old number stays as "cancelled, replaced by …".
- **PDF contents:** number, date, deal ref; both parties (name and area; mobile and detailed address only after both confirm, the same single visibility rule, and the admin always); items, quantity, unit price, total; delivery terms; deposit and balance (from `Payments:DepositPercent`); the supplier's payment terms; offer notes; the confirmation state of each party; a "DealZone doesn't hold money" note.
- **VAT 14% on the commission only:** shown only when the new flag `Features:Commission` is ON **and** `Commission:RatePercent` is set. Both are OFF/empty now, so there's no commission or VAT line. No number is hard-coded. The VAT rate comes from the existing `PricingSettings:VatRate`.
- **Library:** QuestPDF 2024.3.5 (it was already in the local NuGet cache). It does text shaping with HarfBuzz, so Arabic letters join correctly, plus per-paragraph RTL, and it ships its own native renderer for Windows and Linux (Azure). **Licence:** the QuestPDF "Community" licence is free for organisations under USD 1M annual revenue. This needs confirming with Omar.
- **Visual check:** I rendered both languages to images and checked them. Arabic: letters joined, page right-to-left, and the mobile number, PO number and amounts kept their order (wrapped in Unicode isolates). Data typed in the other language keeps its own direction. Numbers use Western digits with standard separators in both languages, as on Egyptian invoices; dates use the language's month names.
- **Font (decided, 2026-12-09):** Youssef approved downloading the brand font Cairo (SIL OFL 1.1). Upstream (Google Fonts `ofl/cairo`) ships only a variable font, so static `Cairo-Regular.ttf` (400) and `Cairo-Bold.ttf` (700) were instanced from it with fontTools, with no glyph changes, and committed with `OFL.txt` in `Infrastructure/Documents/Fonts/` (source and hash in its README). Both PDFs now embed Cairo, and the Arabic PDF works without any server setting. `pdf.fontMissing` stays as a guard.

## Item 11: contact after confirmation + WhatsApp
- **Single rule, both directions:** `ContactVisibility.CanSeeCompanyContact` (the P0 rule, extended from "buyer only" to either party). A company always sees its own data, the admin sees everything, and the other party sees mobile, WhatsApp and detailed address only once both parties confirmed the PO and the order is still active (Confirmed … Rated, or a dispute raised after that). Cancelled and Legacy hide it again. Enforced in the API response (`contacts` in the deal detail), not only in the UI.
- The company name and area (governorate/city) are always visible, as CLAUDE.md says.
- **Mobile source:** the company's corporate phone, else the primary contact user's mobile. It is normalized to `+20…` with the existing `EgyptianMobile` helper. The WhatsApp number is the same without "+". If the number isn't a valid Egyptian mobile, it is shown as entered but there is no WhatsApp button.
- **WhatsApp:** a plain `https://wa.me/<number>?text=…` link (no API, no cost) with a ready message in the user's language that names the PO number (or the deal number before a PO exists). It opens in a new tab with `noopener`.
- Each party sees the **other** party's card; the admin sees both.
- "Payment details" (from CLAUDE.md) aren't stored anywhere: per your instruction we store no account numbers. The parties exchange them over WhatsApp after confirmation.

## Deferred
- About 40 older notifications are stored as fixed text (mixed Arabic/English) in Offer, Shipping, Admin, Review and Verification. They should move to `LocalizedText` the same way.
- Inline `isAr ? … : …` texts across older pages should move to i18n gradually.
- Email notifications (when a quote arrives / the status changes) don't exist in the code yet.

## Browser test (full scenario, AR then EN, isolated DB `DealZoneDb_P1Test`)
- **Arabic:** RFQ → offer → accept → PO **DZ-0001** (Arabic + English PDF downloaded) → both confirm (contacts + wa.me unlocked) → deposit receipt 31,500 → supplier confirms → "received and matches spec" → balance receipt 73,500 → supplier confirms → Completed → both rate → **Rated**.
- **English:** the same flow with a new RFQ → PO **DZ-0002** (English PDF 200 OK, embedded fonts, 1 page) → deposit 27,000 (InstaPay) → balance 63,000 (cheque) → **Rated**. The status history shows every step with who did it.
- No admin step was needed in this scenario.
- **Found during the test, outside P1-A (deferred):**
  - The old "submit offer" page still shows some English text in Arabic mode ("Back to RFQ", "Offer Valid Until", "Submit Offer") and English toasts ("Offer submitted successfully!").
  - The unit price field on that page rejects decimals (`step=1`), so 42.5 can't be entered.
  - The rating dialog title differs between languages ("تقييم الطرف الآخر" vs "Leave Review"). Cosmetic only.
