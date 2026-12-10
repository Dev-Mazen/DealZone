# Stored mobile numbers: normalization (P2 P-02)

Migration `20261210100000_NormalizeStoredMobiles` (data only, with a Down). **Prepared and tested on `DealZoneDb_P1Test` only. NOT applied to the main database `DealZoneDb_Dev`.** It waits for a backup and Youssef's approval.

## What it does
- Columns: `Users.PhoneNumber` and `CompanyContactDetails.CorporatePhone`.
- A value with a **clear** Egyptian mobile shape (`01XXXXXXXXX`, `+201XXXXXXXXX`, `00201XXXXXXXXX`, operator digit 0/1/2/5; spaces, dashes, brackets and Arabic-Indic digits tolerated) is rewritten to `+201XXXXXXXXX`. Same rule as `EgyptianMobile.Normalize`.
- Anything else is **not changed and not guessed**. It is listed below.
- Every changed value is saved first in a side table `PhoneNormalizationLog` (old, new). Down puts the old value back only where the row still holds the value the migration wrote, then drops the table.

## Result on `DealZoneDb_P1Test` (2026-12-10)
- Up → Down → Up tested. After Down the counts are back to the originals, and the log table is gone.
- Changed: **4** user numbers, **2** company numbers. All the rest of the users (13) were already in the final form.

## Not clear: left as they are (IDs only, no numbers in this report)

| Table | ID | Shape |
|---|---|---|
| CompanyContactDetails (CompanyId) | `20000000-0000-0000-0000-000000000001` | 10 digits after `+`, not a mobile |
| CompanyContactDetails | `20000000-0000-0000-0000-000000000002` | same |
| CompanyContactDetails | `20000000-0000-0000-0000-000000000003` | same |
| CompanyContactDetails | `20000000-0000-0000-0000-000000000004` | same |
| CompanyContactDetails | `20000000-0000-0000-0000-000000000005` | 11 digits after `+` |
| CompanyContactDetails | `20000000-0000-0000-0000-000000000006` | 10 digits after `+`, not a mobile |
| CompanyContactDetails | `20000000-0000-0000-0000-000000000007` | same |
| CompanyContactDetails | `20000000-0000-0000-0000-000000000009` | same |
| CompanyContactDetails | `20000000-0000-0000-0000-000000000010` | same |

All 9 are `[Sample]` demo companies; the shape looks like landlines (the corporate phone is allowed to be a landline). Users: none unclear.

## For the main database (for Omar, read-only count of what the migration would change or flag)

```sql
SELECT 'Users to change', COUNT(*) FROM Users
WHERE PhoneNumber IS NOT NULL AND PhoneNumber NOT LIKE '+201[0125][0-9][0-9][0-9][0-9][0-9][0-9][0-9][0-9]'
UNION ALL
SELECT 'Companies not in final form', COUNT(*) FROM CompanyContactDetails
WHERE CorporatePhone NOT LIKE '+201[0125][0-9][0-9][0-9][0-9][0-9][0-9][0-9][0-9]';
```

(The first number is an upper bound: some of those are unclear and stay as they are.)
