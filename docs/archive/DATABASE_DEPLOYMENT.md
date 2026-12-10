⚠️ قديم ومش مرجع / Old, not a reference. Written for an earlier version of the idea; see README.md, CLAUDE.md and docs/FINAL_AUDIT.md instead.

# Database Deployment & Migration Guide — SQL Server

This guide provides instructions for deploying and migrating the **DealZone** Microsoft SQL Server database for production on **MonsterASP.NET** or any hosted SQL Server instance.

**Repository review, 2026-11-28:** the canonical source contains 23 migrations. The existing “Full” SQL script contains only 22 and omits Avatar. This guide is a historical rollout procedure, not authorization or verification for a current target. Read the [current script inventory and operational limits](docs/ENVIRONMENT_BASELINE.md) and [execution ledger](docs/REFACTORING_EXECUTION_LEDGER.md) before selecting any script.

---

## 1. Overview of EF Core Migrations

The canonical Entity Framework Core source contains the following 23 ordered migrations as inspected on 2026-11-28. This list describes source history, not the migration state of any deployment:

1. `20261030143637_InitialCreate`
2. `20261030150059_AddAuthenticationAndRefreshTokens`
3. `20261030155236_AddVerificationWorkflow`
4. `20261030162115_AddCatalogAndRfqManagement`
5. `20261030170921_AddOffersAndNegotiation`
6. `20261030173630_AddDealsAndDisputesLifecycle`
7. `20261030175518_AddShippingAndReviews`
8. `20261030183944_AddNotifications`
9. `20261030194444_AddConcurrencyUniqueIndexes`
10. `20261108204006_AddCompanyTypeToCompany` — Historical company-type introduction; current application supports Buyer/Supplier only
11. `20261108210735_UserRoles`
12. `20261109235010_AddOfferWithdrawalAndRfqSequence`
13. `20261110010129_AddTenderAndReverseBidding`
14. `20261110180936_AddDirectCatalogPurchasingAndRestrictedCategories`
15. `20261111180118_UnifiedMarketplaceAndProcurementRefactor`
16. `20261114232341_RemoveTendersAndSyncModel` — Legacy Tender/Bid removal; data-preservation review required
17. `20261114234814_CompanyTypeBuyerOrSupplierOnly`
18. `20261115003839_CompanyTypeStrictRequiredAndDataCorrection`
19. `20261115111551_MarketplaceRealProductsAndSchemaIntegrity`
20. `20261115132530_MakeProductMaterialIdOptionalAndRestoreData`
21. `20261115135730_MakeCatalogProductFieldsOptional`
22. `20261115145251_AddEmailVerificationTableAndPreferredLanguage`
23. `20261119191747_AddOptionalProfileAvatar` — Optional profile/avatar support

---

## 2. Deployment Script: `DealZone_Full_Idempotent_Migrations.sql`

We have generated an **idempotent SQL migration script** located at:
`backend/src/DealZone.Infrastructure/Persistence/Scripts/DealZone_Full_Idempotent_Migrations.sql`

### What "Idempotent" Means:

- The script checks the `[__EFMigrationsHistory]` table before applying any migration.
- The checked-in script covers the migration IDs listed in its SQL, not necessarily the latest canonical source. It currently omits `20261119191747_AddOptionalProfileAvatar`.
- Idempotency prevents reapplying recorded migrations; it does not establish compatibility or preserve all existing data.
- This script contains legacy Tender/Bid table drops in `RemoveTendersAndSyncModel`. An existing target needs a data/backup and migration-baseline review before execution; P5-01/P5-04 track that work.

---

## 3. How to Execute the Script via SSMS

1. Open **SQL Server Management Studio (SSMS)**.
2. Connect to your MonsterASP SQL Server instance:
   - **Server name:** e.g., `mssqlX.monsterasp.net,1433`
   - **Authentication:** `SQL Server Authentication`
   - **Login:** Your MonsterASP database username
   - **Password:** Your MonsterASP database password
3. In Object Explorer, locate your assigned database (e.g. `dealzone_db`).
4. Click **New Query** (ensure the database dropdown is set to your database, NOT `master`).
5. Open or paste the contents of `DealZone_Full_Idempotent_Migrations.sql`.
6. Click **Execute** (or press `F5`).
7. Confirm that the query executes successfully with `Commands completed successfully.`

---

## 4. Production Baseline Seed Data

In production (`ASPNETCORE_ENVIRONMENT=Production`):
- `DemoDataSeeder.cs` is **disabled automatically**. Dummy demo companies and transactions are **never** injected into the production database.
- Initial baseline material categories (`Textiles`, `Food`, `Metals`) and standard units of measurement can be seeded safely via `CatalogSeeder.cs` or admin endpoints.
- An initial platform Administrator account can be seeded via the environment variable:
  `AdminSettings__SeedAdminEmail=admin@dealzone.eg`

---

## 5. Backup & Recovery Strategy

1. **MonsterASP Automated Backups:**
   - MonsterASP provides daily backup snapshots in their control panel under **MS SQL Databases** > **Backups**.
2. **Manual On-Demand Backups:**
   - In SSMS, you can generate a complete data and schema export (`.bacpac` or `.sql` script with data) before major platform updates:
     - Right-click Database > **Tasks** > **Generate Scripts...**
     - Select "Schema and Data" under Advanced Scripting Options.
