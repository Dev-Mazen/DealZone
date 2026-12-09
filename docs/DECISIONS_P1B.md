# P1-B decisions

Branch `feat/p1-b`, started from `feat/p1-a`. Each item has its own commit. Migrations are additive, each with a Down, and tested only on the isolated copy `DealZoneDb_P1Test`.

## Youssef's decisions on the P1-A questions (2026-12-09)
- **Cairo font:** approved and bundled (P1-A, `643a225`).
- **QuestPDF:** we keep it. Omar confirms the licence outside the code.
- **Deposit %:** becomes a per-quote field (`DepositPercent`). The global `Payments:DepositPercent` (30) is the default when a quote has none. The PO and the receipts read it from the chosen quote. Done in item 13.
- **Commission:** stays OFF, with no number anywhere.
- **Legacy deals:** proposals are below. Nothing was changed; Youssef decides.
- **Legal name:** hidden before the PO is confirmed, shown in the PO and after confirmation, by the same single visibility rule.

## Legacy deals: proposals only (read from the isolated copy, no contact data, nothing changed)
Both are demo seed deals ("[Sample]" companies) in the **metals** sector, which is closed now.

| Deal | What the data shows | Proposed status | Why |
|---|---|---|---|
| `DZ-DEAL-2026-0042` (1,900,000 EGP, 50 t B500D rebar) | Both parties confirmed on 2026-11-06. Old status was InProgress (2). The shipment is "in transit" with an ETA of 2026-11-13 that has passed. There are no receipts, no delivery confirmation and no ratings. | **Confirmed (30)** | Both confirmations are proven. There is no deposit receipt, so DepositPaid can't be proven, and no delivery confirmation either. Confirmed is the last status the data supports. After that, the parties upload the deposit receipt (or the admin cancels it if it was only demo data). |
| `DZ-DEAL-2026-0035` (1,140,000 EGP, 30 t angle steel) | Currently Disputed (80), previous status Legacy. The dispute is "under review", category quantity mismatch: 27 t received instead of 30 t, and 4 bundles damaged. The shipment is marked Failed. There are no receipts. | **Stays Disputed (80); set the previous status to Confirmed (30)** | The dispute is real and still open, so it stays Disputed. The "previous status" is where the order returns if the admin resolves the dispute without cancelling. Confirmed is the last status the data proves: the goods arrived but the buyer did not confirm "received and matches spec", and there is no deposit receipt. |

Also noted: 0042's shipment is marked "DealZone arranged". That conflicts with "we are not a shipping company". It is seed data only; nothing was changed.

**Youssef's answer (2026-12-09): apply the proposals.** Done by the data-only migration `ResolveLegacyDemoDeals` (no hand edits):
- `DZ-DEAL-2026-0042`: Legacy → Confirmed.
- `DZ-DEAL-2026-0035`: stays Disputed; its previous status changes from Legacy to Confirmed.
- Each change runs only if the deal is still in the exact state the decision was made on. Each is logged in `OrderStatusHistory` as an admin change (`admin.change`).
- Down restores the old values and removes those two history rows. Tested up → down → up on `DealZoneDb_P1Test` only.

## Other answers from Youssef (2026-12-09)
- **Chemicals and polymers sectors:** stay closed, as the item 15 migration set them. Approved.
- **P1-A PR:** opened by the user on GitHub.

## Legal name (company legal name)
- The displayed company name is the **trade name**, which is always visible, as CLAUDE.md says.
- The **legal name** follows `ContactVisibility.CanSeeCompanyContact`: the company itself, the admin, or the other party after both confirm the PO.
  - Deal detail: `contacts.buyer/supplier.legalName`.
  - PO: the snapshot stores it. The API response and the PDF show it only when contacts are visible.
- **Removed from public places:**
  - The supplier directory now returns `legalName = null`.
  - Search no longer matches the legal name, so searching for it can't reveal a company.
  - The public profile shows it only to the company itself or the admin.
  - The catalog product's supplier name now uses the trade name instead of the legal name.
- The admin pages (verification) still show it.

## Item 19: governorates as a table
- **New table `Governorates`:** `Code` (stable key, e.g. `cairo`), `NameAr`, `NameEn`, `CountryCode` ("EG" by default), `IsActive`, `SortOrder`, `Aliases` (old spellings such as "Fayoum" or "Monufia", used only to map old values).
  - Seeded with the 27 governorates from the same source the frontend used (`EgyptGovernorates` = `constants/governorates.js`), via EF `HasData`, so the migration inserts them.
  - Migration `AddGovernorates` is additive, with a Down. Tested up → down → up on `DealZoneDb_P1Test`.
- **Old columns kept as they are:**
  - New nullable columns `Companies.GovernorateCode` and `Rfqs.DeliveryGovernorateCode` (FK to the table).
  - The migration maps the old text to the code by code / English / Arabic / alias, ignoring case, spaces, dashes and hamza/ة/ى variants.
  - Unmatched values stay NULL and are never guessed. Result on the isolated copy: **12/12 companies and 14/14 RFQs mapped, 0 unmapped.**
  - New writes (company create/update, RFQ create/update) store both the text and the code.
- **One endpoint:** `GET /api/v1/governorates?country=EG` (anonymous, for registration).
  - In-memory cache for 10 minutes on the server, plus `Cache-Control: max-age=600`.
  - The frontend caches it for an hour (React Query).
- **Validation from the table:** the company and RFQ validators accept any *active* row, so adding a country or deactivating a governorate is data, not code. The error code is `governorate.invalid`, translated in AR/EN.
  - A validator built by hand (unit tests) falls back to the seed list.
- **Frontend:**
  - Registration/onboarding, RFQ, supplier search and profile settings all read the list through `useGovernorates()`.
  - The static `constants/governorates.js` was **removed**: it was the only source, not an offline fallback.
  - The form value stays the English name, so the old text column keeps its format.
- **Admin statistic (`/admin/governorates`, API `GET /api/v1/admin/analytics/governorates?fromDate&toDate&sector`):** per governorate, the number of RFQs and the share that got at least one quote.
  - Filters: date range and sector (root category code).
  - Counted: submitted RFQs (not drafts, not deleted), dated by publication. A quote counts unless withdrawn.
  - Every active governorate is listed, also with zero RFQs, so the gaps are visible. Unmapped old values appear in their own row.
  - The aggregation runs in memory after a narrow projection. That's fine at today's volume; move it to SQL if RFQs grow past tens of thousands.

## Item 13: quote terms (deposit, delivery, notes) and the comparison screen
- **New quote fields (`Offers`):** `DepositPercent` (nullable), `DeliveryScope` (`SelectedGovernorates` | `AllEgypt` | `WarehousePickup`), `DeliveryCost`, and a child table `OfferDeliveryGovernorates` (quote → governorate code, FK to the governorates table).
  - Migration `AddQuoteTerms` is additive with a Down (4 nullable columns + 1 table). Tested up → down → up on `DealZoneDb_P1Test`; 13 quotes and 15 deals intact.
  - Old quotes keep NULL terms. The screen shows them as "not stated (older quote)" and gives no warning; nothing is guessed.
- **Deposit:** 1–100 with up to 2 decimals, or empty = the platform default (`Payments:DepositPercent`, 30 today).
  - 0 is not allowed, because the order flow has a deposit step.
  - The deal stores the quote's value (`Deals.DepositPercent`). The PO and the deposit/balance receipts read it through one helper (`DepositPercentFor`), falling back to the default.
- **Delivery:**
  - `SelectedGovernorates` needs at least one active governorate from the table (codes or AR/EN names are accepted and stored as codes).
  - Pickup forces the delivery cost to 0.
  - The other scopes need a cost ≥ 0, where 0 means "included in the price".
  - The old `ShippingIncluded` flag is now derived (delivered at cost 0), so older screens keep working.
- **Totals:** the deal's agreed price = items total + delivery cost. The PO shows the items total, the delivery cost and the delivery scope/governorates from the chosen quote.
  - The revision rule "the revised price must be lower" still compares the items total only.
- **Price:** up to 2 decimals, checked in the validator (`quote.price.decimals`) and in the form (`step=0.01`).
- **Notes:** the quote notes and item notes use the same rules as negotiation notes: 300 characters and the P0 contact filter, with the same error codes (`negotiation.note.*`).
  - The filter also covers the material specs and payment terms.
  - Payment terms are now **optional**, because the deposit and the delivery are structured fields. Two old unit tests that required them were updated.
- **Comparison (buyer, RFQ page):** each quote shows:
  - total (items + delivery), lead time, verification, rating (average and count), completed deals on DealZone, MOQ, validity
  - deposit (marked "platform default" when the quote has none)
  - "Delivers to" (governorate names in the UI language / all Egypt / pickup) and the delivery cost
  - A clear warning when the quote does not deliver to the RFQ's governorate, or is pickup only (`deliversToBuyer = false`, computed on the server from codes).
  - Only the company name is shown; contact details stay locked as before.
  - Quotes are sorted by total including delivery.
  - The MOQ, verification level and years active come from item 14. Until then they show "not stated" / "verified".
- **Submit and revise pages:** all text now comes from the i18n files (AR/EN), RTL-aware, with the same `QuoteTermsFields` component.
  - The supplier also sees the warning when their governorate selection leaves out the buyer.
  - The unused English-only `offerSchema` / `reviseOfferSchema` were removed from `contracts.js`.
- **Not yet in this item:** deals created from direct purchase / negotiation do not carry quote terms. That is item 12.

## Item 12: direct purchase and negotiation through the same deal flow
- **No new status.** The existing statuses are reused, with their own wording in the UI and in notifications for direct orders:
  - "Order" creates the deal at `AwaitingQuotes`, shown as "awaiting supplier confirmation".
  - When the supplier changes the price, the deal moves to `QuotesReceived`, shown as "new price awaiting the buyer".
  - New transitions:
    - `AwaitingQuotes → Confirmed` (supplier)
    - `AwaitingQuotes → QuotesReceived` (supplier)
    - `QuotesReceived → Confirmed` (buyer, already existed)
    - `AwaitingQuotes/QuotesReceived → Cancelled` (either party or admin)
  - Disputes stay possible only after `Confirmed`.
- **Supplier's answer:** confirm as listed (price, availability and quantity), or set a new unit price (up to 2 decimals) with an optional note, or decline with a reason.
  - A new price recomputes the order (VAT rate frozen at order time). The buyer must explicitly accept it or reject it, which cancels the order.
  - The quantity is not edited by the supplier. If the quantity is not available, the supplier declines and says why; the buyer can order again.
- **After confirmation:** the same flow as an RFQ deal, with no new code: numbered PO, both confirm, deposit receipt, delivery, balance receipt, rating.
  - No PO can be issued or confirmed before the supplier confirms.
  - Contacts stay hidden until both parties confirm the PO.
  - The buyer's delivery address on the purchase stays hidden from the supplier until then (existing rule, unchanged).
- **Stock:** reserved when the order is placed (as before) and given back when the order is declined or cancelled before confirmation.
- **Old direct deals** (already `Confirmed`) are unchanged.
- **Negotiation:** an agreed negotiation already creates a `Confirmed` deal that follows the same PO flow. A test now covers that path, including contact privacy. No code change was needed.
- **Notes:**
  - Order notes now follow the 300-character rule with the contact filter (was 1000 characters with no filter).
  - The supplier's note and the decline reason use the same rules, checked in the API.
- **Price date:** new column `CatalogProducts.PriceUpdatedAtUtc`, set when a price is set or changed.
  - Older rows show the listing's last change date, which is the latest date the price can be from. No data was edited.
- **"Request a quote" button** on each product card: opens the RFQ form prefilled with the product, its minimum quantity and its supplier (a targeted RFQ).
- **Wording:**
  - The order modal is now fully in i18n and explains that the supplier confirms first and payment is directly to the supplier.
  - Notifications are bilingual templates. No cart wording and no online payment.
- **Migration `AddDirectOrderConfirmation`:** additive (3 nullable columns), with a Down. Tested up → down → up on `DealZoneDb_P1Test`; 3 purchases, 12 products and 15 deals intact.
- **Flagged, not changed:** the order modal's VAT estimate still uses a fixed 14% in the frontend, while the backend reads `PricingSettings:VatRate`. Exposing the rate to the frontend is a small follow-up.
- **Fixed in passing:** direct-purchase responses returned the legal name. They now use the trade name, per the legal-name rule.

## Item 14: two-level supplier verification

- **Level 1 (Documents):** the tax card is required; the commercial register is optional. The CR number at registration is optional too (nullable column, unique only when present).
- **Level 2 (FieldVerified):** an admin field visit with the 6-point checklist (shop photo + GPS, owner's ID seen, years active, 3 references, sample, invoices). Each point is stored with its date and the admin's name. Completing the visit needs all 6 points plus the photo. It approves the supplier, sets the level and logs a decision.
- **Owner's ID:** neither the image nor the number is ever stored. The point is only "seen and the name matches". Any value sent is rejected (`fieldVisit.ownerIdNoData`), and the model has no column for it. A test checks this.
- **Badge level:** stored on the company but changed only by the services (document approval, field visit, rejection). Every change adds a `VerificationDecision` row with `Level`. The badge shows only when the company is Approved.
- **Migration backfill:** companies already Approved get Level = Documents, because they were approved under the old CR + tax card rule. This is derived from existing state, not guessed. Old decision rows keep `Level = NULL` (unknown at the time).
- **Migration Down:** if any company has no CR number, Down stops with an error instead of inventing a value.
- **Profile:** minimum order (text, max 60), issues invoices (yes/no/not stated) and founding year. Years active are computed from the founding year. A passed Invoices point in a field visit updates the profile answer.
- **Shop photo:** JPG/PNG checked by content, max 5 MB, admin-only download.
- **References and sample notes:** business names only. The contact-info filter blocks phone numbers, emails and links.
- **Routing:** unchanged rule (Approved suppliers). Both levels receive RFQs; a test checks a field-verified supplier without a CR.
- **Legacy (not changed):** the old English-only approval notification and the inline AR/EN texts in older verification pages. All new texts are in i18n.

## Item 15: sector gate (open / close a sector from the admin)
- **Sector = a root material category.** New column `MaterialCategories.IsOpen` (bit, default 1). Migration `AddSectorIsOpen` is additive with a Down. Tested up → down → up on `DealZoneDb_P1Test`; 15 deals and 14 RFQs intact.
- **Backfill (a visible behaviour change):** the migration closes every root sector except `TEXTILES` (on the test copy: METALS, FOOD, CHEMICALS, POLYMERS), because only textiles is open now. Nothing is deleted. The admin can reopen any sector. The seeder creates new Food/Metals roots closed.
- **What "closed" does:**
  - Products and materials of the sector are not listed in the marketplace/catalog. The admin product view is unfiltered.
  - An RFQ is still accepted and stored; it is not routed to suppliers, no supplier is notified, and it is not offered in supplier discovery.
  - An RFQ with categories in several sectors is routed only into the open ones. It counts as closed only when none of its categories is in an open sector (`RfqDetailResponse.SectorClosed`).
  - The buyer sees "We saved your request and we'll contact you. We can't promise offers until the sector opens." on the form (once a closed category is picked) and on the RFQ page. No promise of offers.
  - Existing deals, POs and shipments in a closed sector continue as they are.
- **Admin:** `GET /api/v1/admin/sectors` and `PUT /api/v1/admin/sectors/{id}/open` (SystemAdmin). Page `/admin/sectors`: status, RFQs received, distinct buyers and active products per sector (the demand signal for the Stage-Gate), with a confirm step. Only root categories can be toggled. Each change is logged with the admin id.
- **One rule in one place:** `SectorGate` (closed category ids, "RFQ is in a closed sector").
- **Not in this item (flagged):**
  - The supplier directory is not filtered by sector: suppliers have no category link yet (P1-4 only added profile facts). Demo metals suppliers still show there.
  - "RFQs with no quote after 24 hours" (admin) is a separate row of the review and is not built here.
  - No audit-table row for the toggle, only a log line.
- **Test note:** 126 endpoint integration tests are blocked by the SQL isolation guard (`DEALZONE_TEST_SQL_*` needs an operator approval GUID). They were not run and no approval was invented. The 199 tests that don't need it pass.

### Browser run for item 15 (AR + EN, buyer account, API on `DealZoneDb_P1Test`)
- Public categories API: TEXTILES `isOpen=true`, FOOD and METALS `false`. Products API returns 4 products, all textiles.
- Marketplace (EN): the sector list shows only Textiles, "4 products".
- New RFQ form: picking Metals shows "This sector is not open yet" (EN) and "القطاع ده لسه مش مفتوح" (AR); RTL layout checked on screenshot.
- **Admin page `/admin/sectors` (AR + EN, real admin login):** table shows Textiles open, Food and Metals closed with RFQ / buyer / product counts. Opening Metals with the confirm step worked in Arabic (the API then returned `isOpen=true`), and closing it again worked in English. Metals was restored to closed afterwards.

### Item 15 follow-up A: per-sector spec templates
- **Storage (smaller diff):** a nullable JSON column `MaterialCategories.SpecTemplateJson` on the root category, not a new table. Values live in `RfqItems.SpecValuesJson` (JSON object key to value). Migration `AddSectorSpecTemplates` is additive with a Down; tested up → down → up on `DealZoneDb_P1Test`.
- **Template shape:** a list of fields, each with `key`, `type` (`text` / `number` / `select` / `unit`), `required`, `options` (value + English + Arabic label) and labels in both languages. Labels are in the data, so a new sector needs no code.
- **Seeded drafts** (the seeder fills the column only when it is empty, so an edited template is never overwritten):
  - Textiles: fabric type, material, GSM, width (cm), colour, quantity unit (metre / kg).
  - Metals: grade, form, thickness/diameter (mm), quantity unit (ton / kg).
  - Food: product, specification/grade (optional), packaging, quantity unit (kg / ton).
- **The unit-choice is a spec value** (`quantityUnit`), next to the existing quantity and unit-of-measure columns. It records the buyer's chosen unit for the sector; the old unit column is untouched.
- **API:** public `GET /api/v1/catalog/sector-templates` returns open sectors only (Metals and Food drafts are invisible while closed). Admin `GET /api/v1/admin/sectors/spec-templates` returns all of them.
- **Backend validation (RfqService, create and update):** required fields, numbers must be positive, select/unit values must be one of the options, text is capped at 200 characters, unknown keys are dropped. Errors carry codes `rfq.spec.required` / `rfq.spec.invalid` (translated in AR and EN). A closed sector has no template: values are ignored and free text still works. A sector with no template accepts anything.
- **UI:** the RFQ form shows the template fields once a category is picked (reset when the category changes); the RFQ detail page shows the values with labels from the template (raw key/value if the template is no longer public, e.g. the sector was closed afterwards).
- **Not done:** no admin UI to edit a template (data only for now); the template can be changed by the admin API/DB in a later item.

### Item 15 follow-up B: closed-sector demand
- **Flag:** `Rfqs.ClosedSectorDemand` (bit, default 0, indexed). Migration `AddRfqClosedSectorDemand` is additive with a Down; tested up → down → up on `DealZoneDb_P1Test`.
- **When it is set:** once, at the moment the RFQ is submitted (created with publish, or a draft that is published later), using the same `SectorGate` rule as routing: the RFQ has categories and none is in an open sector. A draft has no flag. It is **never changed afterwards**, so opening the sector later keeps the record that the request arrived while it was closed.
- **Backfill (logged):** the migration flags existing submitted, non-deleted RFQs with the same rule in SQL (recursive category tree, categories of the items plus the target category). On `DealZoneDb_P1Test` it flagged 4 of 14 RFQs (3 Food, 2 Metals lines; one Metals draft correctly left unflagged). No other column is touched.
- **Admin list:** `GET /api/v1/admin/sectors/demand?sectorId=&fromUtc=&toUtc=&pageNumber=&pageSize=` (SystemAdmin only), newest first, page size capped at 100. One row per RFQ: sector, material, quantity + unit (first line, plus a line count), governorate, buyer **trade name only**, date. No phone, e-mail, address or legal name. The sector filter and paging run in memory after a narrow query (same approach as the sector counts; fine at today's volume).
- **UI:** a "Closed-sector demand" section on `/admin/sectors` with sector and date filters and Previous/Next paging.
- **Unchanged:** closed-sector RFQs are still not routed and nobody is notified; the buyer still sees "we'll contact you", no promise of offers.

### Item 15 follow-up C: labels of spec values on the RFQ page
- The RFQ detail API now returns `specDisplay` per item: key, label and option label in both languages, resolved from the stored sector template **whatever the sector's open state** (the template stays in the database when a sector closes). No migration. The public templates endpoint is unchanged (open sectors only).
- If the template later loses a field, its label is null and the page shows a generic "Specification" label (AR + EN), never the raw key. The value itself is kept.
