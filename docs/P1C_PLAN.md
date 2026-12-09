# P1-C plan: one session per part, run in order

How to use it: open a **new** session (Sonnet, medium effort) for each part and write:
"Read `docs/P1C_PLAN.md` and do Session N only."

When that session commits, close it and open the next one. Don't run two sessions at the same time: every part touches migrations, `useTranslation.js` and the notification service.

---

## Common rules (every session)

**Scope**
- Work in `D:\Mazen\MyProjects\DealZone` on branch **`feat/p1-c`**. It already exists and starts from `feat/p1-b`.
- Don't explore the whole repo. Start from the files named in your session. Read `CLAUDE.md` once. Don't open the large root `.md`/`.txt` files.
- Don't ask the user. Decide, and log the decision in **`docs/DECISIONS_P1C.md`**, in a section per item.

**Commits**
- One commit per item.
- English message, ending with `Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>`.
- Stage only your own paths. Never `git add -A`. Never commit `.claude/`.
- No push, no merge.

**Migrations**
- Additive, each with a Down. Never drop or rename a column that holds data. Never edit data by hand.
- Test up → down → up **only** on the isolated copy:
  - `CS='Server=localhost;Database=DealZoneDb_P1Test;Integrated Security=True;TrustServerCertificate=True'`
  - From `backend/`: `dotnet ef database update [target] --project src/DealZone.Infrastructure --startup-project src/DealZone.Api --connection "$CS"`
  - Never touch `DealZoneDb_Dev`.
- If an old value has no clear counterpart, don't guess: mark it Legacy and report it.

**Bilingual rule (permanent)**
- Every user-facing text comes from i18n, with English + Arabic together.
  - Frontend: `frontend/src/hooks/useTranslation.js`.
  - Helper: `python C:\Users\Dell\AppData\Local\Temp\dz_scripts\i18n_add.py frontend/src/hooks/useTranslation.js <json {"key":["en","ar"]}>`.
  - Arabic values must contain Arabic letters (use ٪, not %).
  - Backend notification and email texts: `backend/src/DealZone.Application/Common/Localization/Texts/backend_{en,ar}.json`, with the same placeholders in both. Use `LocalizedText(key, args)` and `CreateLocalizedNotificationsForCompanyMembersAsync`.
- API errors carry a code (`ErrorCodes` + `.WithCode(...)` / `ValidationException(field, msg, code)`). The frontend translates by code: `err.message` is already translated.
- The parity test must pass. Every new UI is tested in AR and EN.

**Security and privacy**
- EF or parameterized SQL only.
- Uploads reuse the receipt rules: `PaymentReceiptService.ValidateFile` (real file type, 5 MB, stored outside wwwroot through `IFileStorageService`).
- Secrets go in user-secrets or env, never in the repo.
- Visibility follows the single rule `ContactVisibility.CanSeeCompanyContact`, enforced in the API.

**Money**
- No WhatsApp API.
- No payment, collection, refund or gateway. Never store card or bank numbers.

**Tests**
- Backend in-memory tests: `backend/tests/DealZone.IntegrationTests`. Base: `Orders/OrderFlowTestBase.cs` (Buyer / Supplier / Outsider, `ActAsBuyer` / `ActAsSupplier` / `ActAsAdmin`, `NewDeal(status, poConfirmed)`). Helpers: `Privacy/TestServiceKit.cs` (`NewContext`, `NoOp<T>`, `FakeCurrentUser`, `FixedClock`).
- Frontend: vitest, files `src/**/*.test.jsx` (not `.js`).
- While working, run only your item's tests (`dotnet test --filter ...`, `npx vitest run <path>`).
- Once before each commit, run:
  - `bash C:\Users\Dell\AppData\Local\Temp\dz_scripts\bt.sh` (126 "gated" integration failures are expected and normal).
  - `bash C:\Users\Dell\AppData\Local\Temp\dz_scripts\ft.sh` (tests + build + lint).

**Hard-coding**
- Never hard-code limits or invent numbers. Thresholds go in config or admin settings.

**End of each session**
- A short summary in simple Egyptian Arabic: commits + hashes, test numbers, decisions, anything not done.

---

## Session 1: Item 18 (commission settings) + Item 20 admin lists (no disputes)

### Item 18: commission settings, OFF, with no number anywhere
**Data and settings**
- A `CommissionSettings` table, edited from the admin panel: rate %, minimum, maximum, number of free deals.
  - All nullable, with no default values.
  - The flag `Features:Commission` stays false.
- Today there is an options class `CommissionSettings` in `backend/src/DealZone.Infrastructure/Options/PurchaseOrderSettings.cs` and config `Commission:RatePercent`. Move the source of truth to the table, keep reading config only as a fallback, and log the decision.

**Validation and audit**
- The rate is between 0 and 100. The minimum must be ≤ the maximum. Errors carry codes.
- Every change is logged with who, when, and before/after values (a small audit table).

**Records**
- When the flag is ON: create a `CommissionRecord` for each deal when it reaches `Delivered`, computed from the settings. It is a record only: no invoice, no collection, no blocking.
- When the flag is OFF: record the deal value only.

**Admin page**
- Shows that commission is OFF and why (AR/EN).

**Tests**
- The calculations (rate, min/max, free deals), flag ON/OFF, validation and the audit log.

### Item 20 (part 1): admin lists and counters
**RFQs with no quotes after N hours**
- N comes from config, default 24, and is not hard-coded elsewhere.
- List shows sector, governorate and age.
- Filters: sector, governorate.

**Deal log with values**
- Every deal with sector, governorate, value, status and dates.
- Filters plus CSV export, with **no contact data** (trade names only).
- Extend `AdminAnalyticsController` (`export/deals` already exists: align it) and its service.

**Dashboard counters**
- New RFQs.
- Deals per status.
- Pending verifications.
- Open disputes.

**Tests**
- Threshold from config, filters, CSV has no contact fields, admin-only.

**Commits:** item 18, then item 20 part 1.

---

## Session 2: Item 17 (email + missing notifications)

**Existing code to build on**
- `Infrastructure/Services/SmtpEmailService.cs` (uses `SmtpClient`).
- `DevelopmentEmailService.cs`.
- `Application/Common/Interfaces/IEmailService.cs`.
- `NotificationService.cs`.
- `User.PreferredLanguage` (already exists, default "ar").
- Background jobs live in `Infrastructure/BackgroundJobs/` (see `OfferExpiryBackgroundService.cs`).

**Sender**
- An `IEmailSender` over SMTP (keep what the repo uses unless MailKit is clearly needed).
- Host, port, user and from go in config. The password goes in user-secrets/env only.
- `Features:EmailNotifications` is OFF when there is no config.
- In Development, emails are written to a file/log instead of being sent.

**Outbox**
- An `EmailOutbox` table plus a background service that sends with retry and growing delay.
- Dedupe by event key.
- An email failure never breaks the main operation.

**Content**
- Language: the user's preference, defaulting to the registration language, with Arabic as fallback.
- Same templates as notifications (template key + parameters). Every email links to the relevant page.
- **No contact data or address in any email**, only the site link.

**Events (in-site + email)**
- New quote received.
- Deal status changed.
- PO ready to confirm.
- Receipt uploaded.
- Supplier confirmed/rejected a receipt.
- Shipment update: add the hook now, used in Session 3.
- Dispute opened/resolved.
- New RFQ routed to a supplier.

**Old hard-coded notifications (~40)**
- A migration or script tries to match each one to a template key by its text.
- Unmatched ones keep showing their original text (never broken).
- Report the counts: matched and unmatched.

**Tests**
- Templates in AR/EN.
- The contact-data filter.
- Outbox retry and dedupe.
- The main operation succeeds when sending fails.

**Commit:** item 17.

---

## Session 3: Item 16 (shipment tracking, partner-ready)
If this session gets heavy, commit the backend first (part A), then do the frontend (part B) in a new session.

**Existing code to build on (don't start from scratch)**
- `Domain/Shipping/Shipment.cs`: status, ETA, `TrackingEventsJson`.
- `ShippingEnums.cs`, `ShippingProvider.cs`.
- `Infrastructure/Services/ShippingService.cs`.
- Controllers `DealShipmentsController.cs`, `ShipmentsController.cs`, `AdminShippingController.cs`.
- Keep the old columns and data. Map old statuses to the new ones; anything unclear becomes Legacy, logged.

**Model** (exactly as in CLAUDE.md, "Shipment tracking")
- `Shipment`: Source (Manual | LiveLink | Partner), ProviderCode, ExternalTrackingNumber, Status, ETA, DriverName, DriverPhone, VehiclePlate, LiveLocationUrl, LastLat/LastLng, LastUpdateAt.
- `ShipmentEvent`: normalized Status, Timestamp, Note, PhotoUrl, Lat/Lng, Origin (Supplier | Admin | Provider), RawPayload.
- Normalized statuses: Preparing, OutForDelivery, InTransit, Delayed, Delivered, Failed, Returned.

**Rules**
- A shipment belongs to a deal and can be opened only when the deal is `DepositPaid`.
- Shipment `Delivered` from the supplier does NOT complete the deal. It asks the buyer to "confirm receipt and match", and that confirmation moves the deal to `Delivered`.

**Manual source**
- The supplier changes the status with one tap.
- On OutForDelivery: driver name, phone, plate, ETA, and an optional goods photo (receipt upload rules).

**LiveLink source**
- An optional https link. Allowed domains come from config (Google Maps / WhatsApp).
- The buyer sees a "See the truck's location" button.

**Partner source**
- `IShipmentTrackingProvider` (CreateShipment, GetStatus, MapStatus, VerifyWebhook).
- `POST /api/shipping/webhooks/{providerCode}`: verifies the signature, maps the payload to a ShipmentEvent, idempotent.
- A polling fallback job.
- `ManualProvider` works. `BostaProvider` / `TrellaProvider` are stubs behind flags that stay OFF, with keys in config only.
- No real partner field names or statuses.

**Visibility**
- Driver details and the live link are visible only to the two parties of a confirmed deal, enforced in the API.

**UI**
- One timeline from ShipmentEvent on the deal page. The UI never knows the provider.

**Notifications**
- Notify the buyer on every status change (in-site + the email hook from Session 2).
- A job alerts the admin when the ETA passes with no update.

**Tests**
- Status mapping.
- Webhook idempotency.
- Bad signature rejected.
- Visibility rules.
- No shipment before DepositPaid.
- Shipment Delivered ≠ deal Delivered.

**Commit:** item 16 (or 16a backend / 16b frontend).

---

## Session 4: Item 20 (part 2): disputes

**Existing code to build on**
- `Domain/Deals/DealDispute.cs`.
- `AdminDisputesController.cs`.
- `DealService` (dispute open/resolve, transition table `OrderStatusTransitions`).

**Opening and responding**
- Either party can open a dispute after `Confirmed`, with a reason and evidence files (receipt upload rules).
- The other party replies with its own evidence.

**Admin resolution**
- The admin sees both sides and closes the dispute with an outcome and a note. Outcomes:
  - continue the deal
  - cancel it
  - return it to a previous status
- Everything is written to the status history.

**Company profile**
- Shows counts of disputes resolved for and against the company.
- No automatic effect on ratings.

**Tests**
- Who can open or reply (not outsiders).
- Evidence upload rules.
- Each outcome's transition.
- History rows.
- Profile counts.

**Commit:** item 20 part 2.

---

## Session 5: browser test + final summary

**Servers**
- `.claude/launch.json`: "api-p1test" on port 5023 (isolated DB) and "web" on 5173.
- If admin login fails on the isolated DB, record that and continue with what works.

**Keep it short**
- One pass in Arabic, then English, with screenshots only at key steps:
  1. A deal at DepositPaid → the supplier starts a shipment with driver details and the link.
  2. The buyer sees the timeline and the button.
  3. The supplier marks Delivered → the buyer confirms receipt.
  4. A dispute on another deal → the admin resolves it.
  5. The no-quote RFQ list.
  6. The deal log + CSV.
  7. Dev email files in AR and EN with no contact data.

**Summary (simple Egyptian Arabic, same format as P1-B)**
- Commits + hashes.
- Test numbers.
- Decisions.
- Deferred items.
- What needs Youssef's decision.
- A final list of everything still open in P1.

Then stop the servers.
