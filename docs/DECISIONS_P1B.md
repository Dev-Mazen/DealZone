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
