# SQL-backed runtime verification — 2026-11-27

**Result:** all **142 integration tests passed**, and six real browser journeys passed **32 check groups**, including successful Buyer/Supplier/Admin login and two direct purchases. This extends the earlier [database-unavailable smoke check](RUNTIME_SMOKE_REPORT.md). Existing `DealZoneDb_Dev` was inspected read-only; all migrations, seeding and test writes targeted newly created isolated LocalDB instances.

## Authorization and database choice

The owner authorized creating a test database and pointed out the existing database ending in `Dev`. Inspection found `DealZoneDb_Dev` on the default local SQL Server, with the Avatar migration `20261119191747_AddOptionalProfileAvatar` already recorded. No migration or write was applied to it. The normal local SQL Server instances contain other application databases, so the guarded test suite was run on new dedicated instances instead.

SQL Server 2025 LocalDB was already installed. No database engine, container, dependency or administration application was installed. Two instances were created using the existing `170/Tools/Binn/SqlLocalDB.exe`:

| Instance | Purpose | Final state |
| --- | --- | --- |
| `DealZone_Verify_2d1d104b2e` | Guard negative checks, migration canary, then seeded HTTP/browser runtime | Stopped; databases retained |
| `DealZone_Tests_868477ea82` | Full integration suite, starting with a fresh anchor-only inventory | Stopped; databases retained |

Each instance had a separate `DealZone_IntegrationAnchor`, marker and restricted SQL login. Checks confirmed that the login was not sysadmin, had no `ALTER ANY DATABASE`, and had `CREATE DATABASE` permission in `master`. The test guard generated and verified each test database's server, catalog and Service Broker identity. No guard was weakened or bypassed. The instances were reached through their specific local named pipes. The setup follows Microsoft's [LocalDB documentation](https://learn.microsoft.com/en-us/sql/database-engine/configure-windows/sql-server-express-localdb).

Credentials were generated per instance and saved only in DPAPI-protected temporary CLI XML state files for the current Windows user. Connection strings, passwords and marker values are absent from the repository artifacts. Application configuration files were not edited.

## Isolation and migration evidence

Four negative probes ran the narrow migration canary with: missing approval, wrong initial catalog, wrong marker and wrong server identity. Each was rejected with the guard's isolation error. After each probe, inventory still contained only the anchor: **no test database was created**.

With correct settings, the same migration canary passed (**1 passed, 0 failed, 0 skipped**) and verified zero pending migrations. It created `DealZone_Test_d394e6f0f0be43c4a3d0888ccc905eaa`. Read-only SQL inspection later confirmed **23 applied canonical migrations**, including the Avatar migration. The fresh-database migration test also passed inside the full suite.

The second instance's initial anchor creation encountered LocalDB's shared default file directory: an anchor MDF with the same name already belonged to the first instance. SQL refused to overwrite it. Setup stopped, verified the second instance was still empty, then created its anchor with explicit unique data/log paths. No existing database or file was adopted, replaced or deleted.

## Full integration suite

From the repository root, with the three guard environment variables pointing to the fresh second instance:

```powershell
dotnet test backend/tests/DealZone.IntegrationTests/DealZone.IntegrationTests.csproj --no-build --no-restore --verbosity minimal --logger 'trx;LogFileName=isolated-integration.trx' --results-directory $resultsDir
```

The existing factory, test cases and application code were unchanged. Background jobs were disabled by process-only overrides; file storage used a unique temporary directory. The existing factory selects the in-memory development email service. No real email delivery was requested. Result: **142 passed, 0 failed, 0 skipped**, exit **0**, reported duration **8 m 42 s**.

| Test area | Passed |
| --- | ---: |
| Authentication and email verification | 17 |
| Company and authorization policies | 15 |
| Admin verification and verification documents | 13 |
| Catalog and direct purchase | 19 |
| RFQ, targeted RFQ and supplier offers | 21 |
| Deals, shipping and reviews | 12 |
| Profile Avatar | 4 |
| Notifications | 9 |
| Error handling, CORS, health, security and OpenAPI | 18 |
| Persistence/model, migration, seeder and infrastructure | 11 |
| Existing Batch4Part1 cases | 3 |
| **Total** | **142** |

The authoritative per-test outcomes and total are in [isolated-integration-results.json](performance/isolated-integration-results.json); it omits captured console output, tokens, email confirmation codes and connection settings. The raw TRX and console log remain in the Windows temporary directory `dealzone-integration-20261127`, outside Git.

## Real HTTP and browser verification

The canary database was then seeded with the project's existing synthetic demo data. The API ran on `http://localhost:5023` in Development using an explicit connection to that generated database. Seeders ran only there. Background jobs were disabled; email used `DevelopmentEmailService`; private file storage was redirected to a new temporary directory. Vite served the actual frontend on `http://localhost:5173` with its existing API base configuration.

Direct HTTP checks passed for healthy SQL-backed health, successful login/profile for Buyer/Supplier/Admin, Buyer/Supplier RFQ, negotiation and deal lists, and a populated public product catalog (nine products returned). These were functional checks, not an API latency baseline.

The [browser script](../frontend/tests/runtime-sql.browser.mjs) ran six fresh contexts: Buyer/Supplier/Admin in English at 1366×900 and Arabic at 390×900. External browser requests were blocked; API responses were real. All six scenarios passed, totaling **32 check groups**:

- Login through the actual form, role-specific redirect and persisted access token for all three roles.
- RFQ, negotiation and deal list pages with successful real HTTP responses for Buyer and Supplier.
- Buyer direct purchase from marketplace, successful **201** response from `/api/v1/purchases/direct`, and navigation to the new deal detail, in both English and Arabic.
- No uncaught JavaScript exceptions or API 5xx responses during the recorded journeys.

Machine-readable evidence: [runtime-sql-browser-results.json](performance/runtime-sql-browser-results.json). Initial harness attempts needed corrections to preserve tokens across full-page navigation, identify the delivery-address input and observe the actual purchase API route. Those attempt timings were not recorded as passed scenarios; one preliminary synthetic purchase also succeeded before its response selector was corrected. Application code was not changed to accommodate the checks.

To repeat the browser script, first provision and seed a fresh isolated SQL target and run the API/Vite hosts with the overrides above. Then set `DEALZONE_SQL_SMOKE_TARGET=isolated-localdb`, `DEALZONE_PLAYWRIGHT` to the existing Playwright package, `DEALZONE_CHROME` to Chrome and `DEALZONE_SQL_SMOKE_RESULTS` to the desired JSON output path; run `node frontend/tests/runtime-sql.browser.mjs`. It writes purchases and must not be pointed at an application database. It is an explicit browser command, not part of `npm test`.

## Limits and retained state

- The SQL tests used version 17.0.4025.3 LocalDB and synthetic fixtures, not the current Dev data or production hosting. Passing these tests does not establish every workflow, browser or deployment condition.
- The existing four supplier-products lint errors and 100 warnings remain. The separate component test runner gap and mobile rendering/layout observations also remain.
- The original local server's database inventory and Dev Avatar migration record were checked again after execution; no new databases appeared there. Tests and runtime used distinct LocalDB endpoints throughout.
- Temporary API/Vite hosts and both new LocalDB instances were stopped. Test databases were retained for review; no teardown drop, production deployment, commit or push was performed. A new guarded test process requires a fresh anchor-only instance, because the guard deliberately rejects databases created by a previous process.
- Task-owned repository changes: this report, sanitized result JSON files, the browser script, and current status/ledger updates. Existing application changes were preserved.
