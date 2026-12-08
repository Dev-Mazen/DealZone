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
(see below)

## Item 6: mobile number
(see below)

## Item 7: secrets
(see below)

## Deferred to P1
(see below)

## Deferred to P2
- The fixed 14% VAT in direct purchase (`PricingSettings` / `DirectPurchase.VatRate` default) is left as is.
