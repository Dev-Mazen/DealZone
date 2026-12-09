# Verified suppliers under the new verification rule (P2 A-11)

The new rule: «المستوى 1: سجل تجاري + بطاقة ضريبية (اختياريين، لكنهم الأساس). من غيرهم أو لو ناقص واحد: زيارة ميدانية (المستوى 2) بقايمة الـ6 نقاط».

**Nothing was changed for these suppliers.** Their status (Approved) and level stay as they are. This report only lists which base documents each one is missing, so Youssef can decide whether to ask them for the missing document or schedule a field visit. No contact data is included (IDs only).

## Source

- Database: the isolated copy `DealZoneDb_P1Test` (read-only query). The main database was not touched.
- Date: 2026-12-10.

## Result: 4 verified suppliers

| Company ID | Sample data? | Level now | Commercial register | Tax card | Missing |
|---|---|---|---|---|---|
| `20000000-0000-0000-0000-000000000003` | Yes (`[Sample]`) | Documents (1) | ✗ | ✗ | Both |
| `20000000-0000-0000-0000-000000000004` | Yes (`[Sample]`) | Documents (1) | ✗ | ✗ | Both |
| `20000000-0000-0000-0000-000000000005` | Yes (`[Sample]`) | Documents (1) | ✗ | ✗ | Both |
| `1bfc4e91-b93f-44fa-ad02-220f30fcaf78` | No | Documents (1) | ✓ | ✓ | None |

- With both documents: **1**.
- Missing one document: **0**.
- Missing both: **3**, all `[Sample]` demo companies created by the seeder without files.

## The same query for the main database (for Omar, read-only)

```sql
SELECT c.Id,
       c.VerificationLevel,
       CASE WHEN EXISTS (SELECT 1 FROM VerificationDocuments d WHERE d.CompanyId = c.Id AND d.DocumentType = 1) THEN 1 ELSE 0 END AS HasCommercialRegister,
       CASE WHEN EXISTS (SELECT 1 FROM VerificationDocuments d WHERE d.CompanyId = c.Id AND d.DocumentType = 2) THEN 1 ELSE 0 END AS HasTaxCard
FROM Companies c
WHERE c.CompanyType = 'Supplier' AND c.VerificationStatus = 2
ORDER BY c.CreatedAtUtc;
```
