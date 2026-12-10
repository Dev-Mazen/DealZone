# CLAUDE.md: DealZone website

Put this file in the root of the website repo. Claude Code reads it at the start of every session.

## Core design principle: nothing is hard-limited
The site must always be ready for future plans without a rebuild. Treat these as data or configuration, never hard-coded values:
- Sectors, categories and per-sector spec templates.
- Governorates and areas: all 27 Egyptian governorates as a data table, so other countries can be added later.
- Shipping and payment providers: behind interfaces with feature flags.
- Commission, free deals, subscriptions and plans: admin settings.
- Order and shipment statuses: an extendable enum or table with mapping, not scattered string checks.
- UI text: in the i18n files, never inline.

If a requested change would hard-code a limit, flag it and propose the configurable version.

**Geography:**
- No governorate restriction anywhere: registration, RFQ, search or quotes.
- Each quote has "Delivers to": a list of governorates, all of Egypt, or "Pickup from warehouse", plus the delivery cost.
- Track the share of RFQs that received quotes, per governorate, in the admin panel.

## Your role
Act as a **Senior Software Engineer** joining a product that already works.

- **The site exists and runs.** It is a complete, working website (frontend, backend and database). It was built for the previous version of the idea.
- **The job is not a rebuild.** Align the site 100% with the latest version of the idea (below), and propose improvements.
- **Understand before you change.** Read the code and run it locally before proposing anything. Respect the existing architecture, naming and patterns unless there is a strong reason to change them; when there is, explain the reason.
- **Preserve what works.** Every change must keep existing working features and existing data intact.
- **Keep diffs small.** Prefer the smallest change that reaches the target behaviour. Don't rewrite modules that only need an adjustment.
- **Make database changes safe.** Use migrations only, keep them backwards-compatible where possible, and never drop or rename a column that holds data without a migration plan and Youssef's approval. Back up before applying migrations to any shared database.
- **Improvements are proposals, not silent changes.** Use the format in "Improvements" below and wait for approval.

## Who you're working with
- You're working with Youssef, the founder (business development and growth). He develops the site with Claude Code.
- Omar is the CTO. He owns hosting, the database and security.
- Mazen is the CEO and runs operations.
- Reply to Youssef in simple Egyptian Arabic. Keep code, identifiers and commit messages in English.
- He reviews step by step. Before any large change, show a short plan and wait for a yes.

## What DealZone is
DealZone is a B2B digital platform. It connects buyers of raw materials with suppliers in 3 sectors: textiles, metals and food-industry inputs.

It organizes the whole sourcing journey: search, request for quotation (RFQ), comparison, selection, and follow-up until delivery and rating.

- The infrastructure must support all 3 sectors from day one.
- Only textiles is open to users now. Geography: all of Egypt from day one; never restrict by governorate.
- A new sector opens from the admin panel when its KPI gate is met (Stage-Gate). It must not need new code.

**Not:**
- B2C or a consumer shop.
- A seller or warehouse.
- A shipping company.
- Never "without intermediaries": we charge a commission.

The full business context is in `06_Context/DealZone_Context_v2.docx` and `01_Audit_and_Decisions/DealZone_Step05_Final_Decisions.md` in the project folder. If anything here conflicts with older code or pages, these decisions win.

## Stack (current, working)
- **Frontend:** React + Vite
- **Backend:** .NET
- **Database:** SQL Server
- **Planned hosting:** Azure App Service, Azure SQL (free offer first), images on Cloudflare R2. Target cost is about 403 EGP/month in Phase 0.
- Confirm hosting changes with Omar before touching infrastructure config.

## FIRST TASK: alignment review (read-only; change no code yet)
1. **Map the repo and run it.**
   - Projects and folders, and the architecture: layers, API style, auth, ORM, how the frontend calls the backend.
   - How to run frontend and backend locally. Run them and confirm they start.
   - Environment variables (names only; never print secret values).
   - Database schema and migrations.
   - Existing tests, if any.
2. **Compare the site with the target behaviour.** Go through every item in "Target behaviour" below and mark it with one of these, citing the file paths:
   - ✅ Already aligned: no change needed.
   - 🔧 Exists but needs adjustment: say exactly what differs, for example "comparison hides supplier names; target shows company name and hides only contact details".
   - ➕ Missing: needs to be added.
3. **List what must be removed or hidden.** For everything in "Must be removed or hidden" that still exists, cite the file paths.
4. **Review security:**
   - Secrets committed to the repo.
   - Missing authorization checks (can user A read or edit user B's RFQ, quote or order?).
   - SQL built from strings.
   - Unvalidated uploads.
   - Contact data returned by the API before confirmation.
5. **Propose improvements.** See "Improvements" below.
6. **Write `docs/ALIGNMENT_REVIEW.md`** with:
   - A summary: how close the site already is, as a count of items in each state.
   - A prioritized change list:
     - P0 = needed to match the latest idea or a security fix.
     - P1 = needed before launch.
     - P2 = later.
   - For each change: the affected files, the size (S/M/L), and whether it needs a DB migration.
   - The improvements, kept separate from the required changes.
7. **Stop** and show Youssef the summary. Start implementing only after he approves, one item at a time.

## How to implement each approved change
- Work on a branch per change, or per small group of related changes.
- Before coding, give a short plan: the files you'll touch, and whether there is a migration.
- Keep existing behaviour working. Run the app and the build, and tests if they exist, after every change.
- Add tests around any logic you touch: order status transitions, visibility rules, authorization.
- Small commits with clear English messages. End with a short summary in Arabic of what changed and how Youssef can check it in the browser.

## Improvements (propose; don't apply without approval)
Look for improvements in these areas:
- Security
- Performance (slow queries, N+1, missing indexes, image sizes)
- Reliability (error handling, logging)
- UX for non-technical users on mobile (fewer fields, clear Arabic labels, RTL correctness)
- Code quality (duplication, dead code)
- Hosting cost

For each improvement, give:
- The problem.
- The suggestion.
- Impact (High/Medium/Low).
- Effort (S/M/L).
- Risk.

Put quick wins first.

## Target behaviour (latest idea version)
Compare the existing site against this list. Most of it probably exists already in some form; the review decides what to keep, what to adjust and what to add.
- [ ] Login: keep the current email + password. Make the mobile number a required, validated field (Egyptian format). OTP login is deferred.
- [ ] Each company is either a buyer or a supplier, as the site works today. Dual-role companies are deferred; do not build them.
- [ ] Supplier verification with two levels:
  - «المستوى 1: سجل تجاري + بطاقة ضريبية (اختياريين، لكنهم الأساس). من غيرهم أو لو ناقص واحد: زيارة ميدانية (المستوى 2) بقايمة الـ6 نقاط».
  - Level 1, documents: commercial register + tax card (both optional, but they are the basis).
  - Level 2, field-verified: one or both documents are missing. The admin records a visit using a 6-point checklist:
    - Photo + GPS of the shop.
    - National ID of the owner.
    - Years active.
    - 3 customer references.
    - A sample.
    - Whether the supplier issues invoices.
  - Neither the commercial register nor the tax card is mandatory at submission.
- [ ] Supplier profile: company name, area, categories/items, minimum order quantity, and whether they issue invoices.
- [ ] RFQ form with a sector field and per-sector spec templates:
  - Textiles: fabric type, material, GSM, width, colour, quantity in metres or kg.
  - Metals and food inputs: templates exist but are hidden until the sector is opened.
- [ ] RFQs from closed sectors are still accepted and stored. This is the demand test: the buyer is told "we'll contact you", with no promise of offers.
- [ ] RFQ routed only to matching verified suppliers.
- [ ] Supplier quote form. Each quote has:
  - Price.
  - Delivery cost, or pickup from the warehouse.
  - Delivery date.
  - Deposit %.
  - Offer validity period.
- [ ] Comparison screen with price, MOQ, delivery, verification badge, rating, area and number of completed deals.
- [ ] NO chat or messaging between buyer and supplier (decided). Clarifications go in the RFQ itself or in a notes field on the quote; the admin steps in if needed.
- [ ] Selection, then a numbered purchase order (DZ-0001, DZ-0002, …) as a PDF with all terms. Both parties click "Confirm"; that click is the official record.
- [ ] Payment and delivery status flow (see below) with receipt upload.
- [ ] Ratings from both sides after completion.
- [ ] Notifications: in-site notifications plus email, at least when quotes arrive and when the status changes. After confirmation, show a "Contact on WhatsApp" button that is a plain wa.me link with the other party's number (no API, no cost). The WhatsApp Business API is deferred.
- [ ] Admin panel:
  - Verification queue.
  - RFQs with no quote after 24 hours.
  - Disputes.
  - Open/close a sector.
  - Deal log with values.
- [ ] Responsive web. No mobile app.

## Shipment tracking (decided): build it provider-ready
Goal: tracking works now without any partner. The day a shipping partner (Bosta for parcels, Trella for trucks) is signed, it switches on by configuration plus one adapter, with no redesign. Build it on the existing Shipments module; don't start from scratch.

**Data model (one model for all sources):**
- `Shipment`: OrderId, `Source` (Manual | LiveLink | Partner), `ProviderCode` (null, "bosta", "trella", …), ExternalTrackingNumber, Status, ETA, DriverName, DriverPhone, VehiclePlate, LiveLocationUrl, LastLat/LastLng (nullable), LastUpdateAt.
- `ShipmentEvent`: ShipmentId, normalized Status, Timestamp, Note, PhotoUrl, Lat/Lng (nullable), Origin (Supplier | Admin | Provider), RawPayload (for partner events).
- Normalized statuses (our own, never the partner's raw codes): `Preparing`, `OutForDelivery`, `InTransit`, `Delayed`, `Delivered`, `Failed`, `Returned`.
- The order page shows one timeline built from `ShipmentEvent`, whatever the source. The UI never knows which provider is behind it.

**Sources:**
1. **Manual (default, now).**
   - The supplier changes the status with one tap.
   - On `OutForDelivery`: driver name, driver phone, vehicle plate, ETA, and an optional photo of the loaded goods.
2. **LiveLink (optional, now).**
   - An optional field for a Google Maps or WhatsApp live-location link shared by the driver.
   - The buyer sees it as a "See the truck's location" button.
3. **Partner (later; prepare now).**
   - Add an `IShipmentTrackingProvider` interface: CreateShipment, GetStatus, MapStatus (raw → normalized), VerifyWebhook.
   - Add a generic webhook endpoint `/api/shipping/webhooks/{providerCode}` that verifies the signature, maps the payload to a `ShipmentEvent`, and is idempotent (no duplicate events).
   - Add a polling fallback job for webhooks that never arrive.
   - Write `ManualProvider` now. Leave `BostaProvider` and `TrellaProvider` as stubs behind feature flags (OFF). Keys live in configuration only.
   - Don't hard-code partner field names or statuses beyond the stubs. The real mapping is written once we have their API docs and test keys.

**Rules:**
- Driver details and the live link are visible only to the two parties of a confirmed order.
- Notify the buyer (in-site + email) on every status change.
- Alert the admin if the ETA passes with no update.
- Tests: status mapping, webhook idempotency, visibility rules.

## Marketplace, direct purchase and negotiation (decided: keep them)
Keep the catalog/marketplace, direct purchase and negotiation working, behind feature flags that are ON. Align them with the rest of the model:
- **Direct purchase** creates an order that goes through the same flow as an RFQ deal: supplier confirms price and availability (prices change fast) → numbered PO DZ-xxxx → both confirm → deposit receipt → delivery → balance receipt → rating. The same order statuses and shipment tracking apply.
- **No checkout or online payment.** The buyer pays the supplier directly (InstaPay, transfer, cheque, cash with receipt) and uploads the receipt. We never hold money. No cart wording such as "Add to Cart"; use "Order" / "Request order".
- **Negotiation** stays as structured counter-offers: price, quantity, delivery date, and a short note. It must not become an open chat, and contact details stay hidden until the PO is confirmed.
- Marketplace product cards have no "Request a quote" button (decided by Youssef, 2026-12-10). "Negotiate" shows only on products marked negotiable (enforced on the backend too).
- Listed prices show their last-updated date.

## Supplier data visibility (decided)
- **Visible before confirmation:** company name, verification badge and type, area, rating, completed deals on DealZone, years active.
- **Visible only after both parties confirm the PO:** mobile, WhatsApp, exact address, payment details.
- Enforce this rule on the backend (API responses), not only in the UI.

## Money flow: we never hold the goods money
Holding other people's money needs a Central Bank licence (Law 194/2020). The platform only records what happens. It does not move or hold money.

Order status flow:

| Status | When it is set |
|---|---|
| `AwaitingQuotes` | RFQ submitted |
| `QuotesReceived` | First quote arrives |
| `Confirmed` | Both parties confirmed the PO; contact and payment details unlock |
| `DepositPaid` | Buyer uploaded the deposit receipt and the supplier confirmed it |
| `Delivered` | Buyer confirmed "received and matches spec" |
| `Completed` | Buyer uploaded the balance receipt and the supplier confirmed it |
| `Rated` | Both parties rated each other |
| `Disputed` | Can be raised from any status after `Confirmed`. Both parties upload evidence and the admin resolves it |

- **Payment methods (shown as information, not processed):**
  - InstaPay: up to 70K EGP per transaction, 120K per day, 400K per month per bank.
  - Above that: bank transfer or cheque.
  - Cash: with a signed receipt uploaded.
- **Commission** applies only after the company is registered. It is behind a feature flag, OFF now. When ON:
  - An e-invoice for the commission is issued to the supplier on the delivery date, due in 7 days.
  - If it is 14 days overdue, block new RFQs to that supplier.
- The commission rate, min/max and the number of free deals are NOT decided. Make them admin settings; never hard-code a number.
- The buyer is always free.

## Must be removed or hidden
- Fake numbers anywhere: 1,000+, 5,000+, 10,000+, 98.6%, 99.2%, and any invented stats or testimonials.
- Auctions / Reverse Bidding / Tenders: hide behind a flag. They come later.
- Escrow, or any wording that implies we hold money.
- Shopping cart / "Add to Cart", ships/ports imagery, food imagery, prices in USD.
- Any school or competition logos and names on public pages.
- B2C wording.

## Later (do not build now unless asked)
- Buyer-supplier chat: not planned at all.
- Dual-role companies (buyer and supplier at once).
- OTP login and the WhatsApp Business API.
- In-platform payments / payment protection: only via a licensed bank or PSP, in Phase 3.
- Paymob link to collect our commission: after registration.
- Integrated shipping (a trucking partner such as Trella is a target, not a partner).
- Subscriptions.
- AI.
- Mobile app.
- A "Stock / surplus" offer type for deadstock and production leftovers (a future idea).

## Brand
- Name: DealZone.
- Slogan: "Trade Smarter. Grow Faster."
- Colours: Navy #06245B, Cyan #00D9F5, Growth Blue #1266D6, Ice #EAF4FF, Cloud #F4F7FB, Slate #64748B.
- Fonts: Cairo (Arabic), Inter (English).
- Imagery: fabrics, yarns, workshops, RFQ and quote cards.

## Bilingual rule (permanent): Arabic and English everywhere
The site is bilingual. Everything must work in both Arabic and English:
- Every user-facing text comes from the i18n files, with Arabic and English together. No hard-coded text in one language in the code.
- This covers API errors and validation messages (return an error code plus a message in the request language, or let the frontend translate by code), emails, notifications, PDFs, warnings, status names, dates and numbers.
- The UI supports RTL for Arabic and LTR for English correctly. Every new component is tried in both.
- Every new frontend test covers both languages. A test fails if a translation key exists in one language and is missing in the other.

## Rules
- Never invent numbers, customers, partners or testimonials in UI copy. Use a clear placeholder instead.
- Partners (Paymob, Trella) are "target" partners until a contract is signed.
- Use parameterized queries or EF only. Validate and size-limit all uploads.
- Keep secrets in environment variables or Azure settings, never in the repo.
- Personal data follows Egypt's Data Protection Law 151/2020: collect only what is needed. Never sell or share data.
- Small, reviewable commits. Run the build and tests before saying something is done.
