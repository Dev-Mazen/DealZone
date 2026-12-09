# P1-C decisions

## Item 18: commission settings (Session 1)

- **Source of truth = table.** New table `CommissionSettings` (single row, all values nullable, no defaults): `RatePercent`, `MinAmount`, `MaxAmount`, `FreeDeals`. Config `Commission:*` (`RatePercent`, plus `MinAmount`/`MaxAmount`/`FreeDeals` added for symmetry) is read **only while the table has no row** (`CommissionSettingsProvider`). Once an admin saves, the table wins even if a field is cleared (clearing = "not decided"). The `Source` (table / config / none) is shown on the admin page.
- **Flag untouched.** `Features:Commission` stays `false`. While OFF the admin can still save values; nothing is charged and the PO shows no commission line.
- **Validation (codes):** rate 0..100 with at most 2 decimals (`commission.rateInvalid`), min/max not negative (`commission.amountInvalid`), min <= max (`commission.minGreaterThanMax`), free deals >= 0 (`commission.freeDealsInvalid`). All four have AR + EN texts.
- **Audit:** table `CommissionSettingAudits` (who, when, before/after JSON). Written in the same save as the change. Viewable on the admin page (last 20).
- **Records:** table `CommissionRecords`, one per deal (unique `DealId`), created when a deal reaches `Delivered`. Hooked in `DealService` at every path that can land on Delivered (buyer confirm, admin status change, dispute resumed to Delivered). Idempotent, saved in the same transaction as the status change. Flag OFF = deal value only (amount null). Flag ON = rate, min, max snapshot plus the computed amount. No invoice, no collection, no blocking.
- **Calculation:** `amount = round(total x rate / 100, 2)`, then raised to the minimum / capped at the maximum. No positive rate = amount null.
- **Free deals (not specified in the plan, my decision):** per **supplier company** (the commission is charged to the supplier), the first N records made **while the flag was ON** are free (amount 0, `IsFreeDeal`). Deals delivered while the flag was OFF do not use up the allowance. Needs Youssef's confirmation: per supplier vs. global.
- **PO commission line:** now reads the table through the provider and applies min/max too (so the PO matches the record). The free-deals allowance is not applied on the PO (depends on delivery history); it is applied on the record.
- **Migration:** `AddCommissionSettingsAndRecords` (3 new tables, nothing existing touched). Tested up -> down (to `ResolveLegacyDemoDeals`) -> up on `DealZoneDb_P1Test` only.
- Existing deals that were already Delivered before this change have no record (no backfill: the commission is OFF, and the numbers are not decided).
