# P0 decisions (items 3–7)

Decisions taken without asking, per the rule "choose the safest option (narrowest permissions, furthest from DB changes)". One line each, with the reason.

## Item 3: buyer data before confirmation
- "Confirmed" means deal status Confirmed / InProgress / Completed, or Disputed when the status before the dispute was one of those. Reason: these statuses only exist after both parties confirmed. AwaitingConfirmation and Cancelled stay hidden.
- One rule (`ContactVisibility`) is used by RFQ, direct purchase and negotiation responses. Reason: a single place to change in P1 item 8.
- Hidden for the supplier before confirmation: `DeliveryAddress` (RFQ returns an empty string because the field is non-nullable in the DTO; purchase and negotiation return null). Reason: no DTO shape change, so there is no frontend break.
- Still visible before confirmation: buyer company name, governorate and city (the "area" in CLAUDE.md). Reason: the spec allows the area; city is not an exact location.
- Platform admins keep seeing the address in negotiations (unchanged behaviour). Reason: they are not a counterparty, and this does not widen access.
- No other buyer contact field (phone, email, GPS) is returned by RFQ, offer, purchase or negotiation DTOs today. Shipments, which hold addresses, can only be created after confirmation.
- Public company profile: `Website` stays; there is no phone or email in the public DTOs (locked by a test).

## Item 4: verification files
- Approval is blocked if ANY uploaded document's file is missing, not only the two required ones. Reason: narrowest rule; the admin must review real files.
- The missing-file check runs on the live storage when the admin opens the company and again on approve. Reason: no DB column (`FileMissing` is computed, not stored).
- The `FileMissing` flag is added to the existing document DTO as an optional field. Reason: an additive change, so old clients keep working.
- The "Request changes" flow is the way to ask the company to re-upload. Reason: it already exists; no new flow needed.
- Demo or seed companies whose documents never had real files will now show "File missing" and cannot be approved until files are uploaded. This is intended.

## Item 5: RFQ routing
- "Routing" means which suppliers get the new-RFQ notification. The open RFQ list (Discover) is unchanged. Reason: it is an existing working feature; narrowing it needs a product decision.
- Only companies with type Supplier, Approved, active and not deleted are candidates. Before, buyers could get the notification too.
- Category: the RFQ's item categories plus its target category. Sector: the root of the category tree (TEXTILES / METALS / FOOD). Reason: there is no supplier-category table, and adding one is a DB change.
- Order: (1) suppliers with active products in the exact category, most products first; (2) suppliers with products anywhere in the same sector; (3) suppliers whose free-text IndustrySector matches the sector keywords in `Routing:SectorKeywords`. Reason: closest first, all from existing data.
- The sector keywords are configuration (appsettings), not code. Reason: "nothing hard-limited".
- An RFQ with no known category is routed to nobody, and a warning is logged. Reason: safest; it still shows in the open list.
- Fixed in passing: an RFQ created with "publish immediately" sent no notifications at all. Both publish paths now use the same routing.
- Closed-sector handling (store the RFQ, "we will contact you") is P1 item 13.

## Item 6: mobile number
- Accepted input: 01XXXXXXXXX, +201XXXXXXXXX, and also 00201XXXXXXXXX. The operator digit must be 0, 1, 2 or 5. Spaces, dashes and Arabic-Indic digits are cleaned first. Reason: matches what people type; anything else is rejected.
- Stored form: +201XXXXXXXXX (E.164), in both backend and frontend. Reason: one form, ready for the wa.me link in P1 item 8.
- Required at registration. On profile update it stays optional for accounts that never had a mobile; once set, it cannot be cleared. Reason: old accounts must keep working, and new data must not lose the number.
- Existing stored numbers are not rewritten. Reason: that would be a data migration; they are normalized the next time the user saves the profile.
- Old accounts without a mobile see a banner in the app linking to the profile page. Nothing is blocked.
- The texts say nothing about the number being verified (no OTP); a test locks this.
- The company corporate-phone field in onboarding reuses the stricter shared regex. Same rule, no new behaviour.
- The gated (DB) integration tests that registered without a mobile now send one, so they still pass when run on a test DB.

## Item 7: secrets
- The dev JWT key went to user-secrets as a NEW random key, not a copy of the old one. Reason: the old key is in git history and must be treated as leaked.
- `appsettings.Development.json` is now in `.gitignore` and untracked (`git rm --cached`; the local file stays). `appsettings.Example.json` holds the same settings with placeholders. Reason: the request said to ignore it, and ignoring a tracked file only works once it is untracked. Teammates copy the example file after pulling (steps in SECURITY_TODO.md).
- The startup check refuses empty and `CHANGE_ME...` keys in every environment, and refuses the old leaked key in non-Development by comparing its SHA-256. Reason: keep the protection without keeping the secret.
- The integration test factory now uses a random key per run. Reason: tests must not depend on a local secret file.
- The demo-account password in the seeder and demo docs is left (local Development test data); it is reported in SECURITY_TODO.md.
- Git history is not touched; the steps are written down for Omar.

## Small fixes: direct order wording and negotiation notes
- Direct purchase button now reads "اطلب / Request order" (i18n `marketplace.requestOrder`), no bag icon; the modal submit reads "إرسال الطلب / Send order". The "Buy now" filter pill became "سعر ثابت (طلب مباشر)" for consistency. Reason: no cart or buy wording anywhere.
- Notes with contact details are **rejected** with a clear message, not silently stripped. Reason: stripping changes what the user wrote without telling them; rejecting is clearer and safer.
- The same rule (300 chars, no phone/email/link) also applies to the reject reason. Reason: it is another free-text field the other party sees.
- Phone = 10+ digits in a row (spaces/dashes allowed, Latin or Arabic digits). Short numbers such as prices, GSM and dates stay allowed. Email also catches "(at)". Links catch http(s), www, wa.me, t.me and common domains. The same patterns exist in the backend (`NegotiationNote.cs`) and the frontend (`negotiationNote.js`); the backend is the real gate.

## Deferred to P1
- Supplier-category table (an explicit list of categories each supplier sells), for better RFQ routing than catalog products plus keywords. Needs a migration.
- Storing a "file missing" state on verification documents (today it is computed live). Needs a migration; only worth it if storage moves to R2.
- Normalizing existing stored mobile numbers in the DB. A data migration; today they are normalized on the next profile save.

## Deferred to P2
- The fixed 14% VAT in direct purchase (`PricingSettings` / `DirectPurchase.VatRate` default) is left as is.
