# Repository environment and execution baseline

Inspected on **2026-11-28 (Cairo)** at `main`, `39d5ac6`, including the existing uncommitted changes. This completes the repository inventory portion of P0-02. This document records local tooling, source configuration and previous verification; it does not establish the configuration or readiness of a deployed service.

## Local tools and reproducibility

| Item | Observed evidence |
| --- | --- |
| Shell | PowerShell 7.6.9 |
| .NET SDK | `dotnet --version` and `--list-sdks`: **10.0.301** |
| .NET runtimes relevant to this solution | Installed `Microsoft.AspNetCore.App` **10.0.9**; `Microsoft.NETCore.App` **10.0.9 and 10.0.11**. Older 8/9 families are also installed. This is an installation inventory, not a claim about a production process. |
| Target frameworks | All four source projects and both test projects target `net10.0`. |
| EF command-line tool | Global `dotnet-ef` **9.0.8**, from `dotnet tool list --global`. The project EF SQL Server/Design packages are **10.0.3**. A matching tooling choice is required before a future migration-generation task; no tool was installed, upgraded or executed against a database here. |
| Node/npm | `node --version`: **v22.16.0**; `npm --version`: **10.9.2** |
| SQL tooling | Installed `sqlcmd` and SQL Server 2025 `SqlLocalDB.exe`; LocalDB executable file version **2025.0170.4025.03**. No SQL connection or instance start was performed for this inventory. |
| Version pins absent | No repository `global.json`, local .NET tool manifest, `Directory.Packages.props`, NuGet lockfile, `.nvmrc`, `.node-version` or `.npmrc` was found. `frontend/package.json` has no `engines` field. These are recorded reproducibility gaps; this task adds no tooling configuration. |

`frontend/package-lock.json` uses lockfile version **3**. `npm ls --depth=0 --json` exited 0; every installed direct dependency matched its lockfile version. The package manifest uses ranges for many application dependencies; the lockfile selects the actual versions. Use `npm ci` for the recorded frontend dependency graph.

| Package group | Lockfile/project version |
| --- | --- |
| React / React DOM | 19.3.1 / 19.3.1 |
| Vite / React plugin / Tailwind | 8.3.6 / 6.2.1 / 4.3.4 |
| TanStack Query / Axios / Zustand | 5.106.1 / 1.21.0 / 5.0.16 |
| React Router / React Hook Form / Zod | 7.18.5 / 7.91.0 / 4.6.7 |
| Vitest / jsdom | 5.1.2 / 29.1.1 |
| Testing Library React / user-event / jest-dom | 16.3.3 / 14.6.13 / 8.0.0 |
| i18next / react-i18next | 26.7.2 / 17.1.13 declared and installed; no runtime import found in the application graph |
| EF Core SQL Server / Design | 10.0.3 / 10.0.3 in Infrastructure/API projects |
| API OpenAPI / integration-test hosting | Microsoft.AspNetCore.OpenApi 10.0.9 / Microsoft.AspNetCore.Mvc.Testing 10.0.11 |
| Avatar image processing | SkiaSharp and SkiaSharp.NativeAssets.Linux.NoDependencies 4.157.0 |

The old “Node 20+” prerequisite is insufficient for the current test stack. In this lockfile, Vitest requires `^22.12.0 || ^24.0.0 || >=26.0.0`; jsdom and ESLint also have specific patch-version constraints, and jest-dom requires Node >=22. **22.16.0 is the locally verified version.** No Node/runtime pin was introduced.

SHA-256 at inspection:

```text
frontend/package.json       feaee0ad0cbe1a30034fcddb8115aec8c63e89bcfbb8b21cf92689bfd792c09f
frontend/package-lock.json  612b544f720be96f8635b0405ca88cadd93869b0b3c078adad8e1bddb5340b3b
frontend/vite.config.js     98cc8febbb3e39e36f6a7c98d75ef30526241de8aa1c33bd28050eaff6a45a22
frontend/vitest.config.js   a0abc8c4b59df38e194b6bafa008ac40996502ee79c8b6e42dfe3ff7bfa7a5af
```

NuGet project references are explicit and versioned, but there is no checked-in NuGet lockfile. Infrastructure currently suppresses NU1901–NU1904 warnings. A previous zero-warning build is a build result, not a dependency vulnerability assessment.

## Commands and verification boundaries

Run these from the repository root; install/restore commands change local dependency/build directories:

| Purpose | Command | Database behavior |
| --- | --- | --- |
| Restore frontend graph | `npm ci --prefix frontend` | No application database |
| Frontend tests | `npm test --prefix frontend` | Node contract runner, then Vitest/jsdom; service boundaries stubbed by the page tests |
| Contract/component subsets | `npm run test:contracts --prefix frontend`; `npm run test:components --prefix frontend` | No application database |
| Lint | `npm run lint --prefix frontend` | No application database |
| Production frontend build | `npm run build --prefix frontend` | Compiles assets to `frontend/dist`; does not deploy |
| Restore backend packages | `dotnet restore backend/DealZone.sln` | Does not start the API or run migrations |
| Backend build | `dotnet build backend/DealZone.sln --no-restore --verbosity minimal` | Compiles the solution; does not start the API |
| Backend unit tests | `dotnet test backend/tests/DealZone.UnitTests/DealZone.UnitTests.csproj --no-restore --verbosity minimal` | Domain/Application unit project; no SQL target |
| Database integration/browser tests | See [isolated SQL verification](RUNTIME_SQL_REPORT.md) and `DisposableSqlServerDatabase.cs` | Creates databases, migrates/seeds and writes only through an explicitly configured isolated target; not part of the commands above |

The integration fixture uses SQL Server directly. It does **not** use Testcontainers or require Docker. It requires `DEALZONE_TEST_SQL_CONNECTION`, `DEALZONE_TEST_SQL_SERVER` and `DEALZONE_TEST_SQL_APPROVAL`, validates its `DealZone_IntegrationAnchor`, marker, server identity, restricted login and inventory, and generates a new catalog. It does not drop or reuse an existing catalog. A fresh suite process requires an eligible isolated instance; retained review databases must not be treated as a fresh test instance.

Latest verified outcomes are historical **2026-11-27** evidence, not newly rerun by this documentation task:

- Frontend clean cached install; **219/219 component tests in 12 files**, **5/5 contract groups**; production build passed; lint **0 errors / 100 warnings**. See [frontend inventory](FRONTEND_TESTS.md).
- Backend solution build **0 warnings/errors**; **234/234 unit tests**. See [runtime smoke report](RUNTIME_SMOKE_REPORT.md).
- Isolated SQL **142/142 integration tests**, plus six real browser scenarios / 32 check groups. See [SQL runtime report](RUNTIME_SQL_REPORT.md).
- Frontend benchmark **72 baseline samples**, followed by the [offer-layout comparison](performance/OFFER_LAYOUT_COMPARISON.md). API/SQL performance remains unmeasured.

## Starting the application

After configuring the intended nonproduction database and file-storage target, the documented entry points are:

```powershell
dotnet run --project backend/src/DealZone.Api/DealZone.Api.csproj --launch-profile http
npm run dev --prefix frontend
```

The API `http` launch profile uses Development at `http://localhost:5023`; `https` additionally declares `https://localhost:7192`. Vite uses its default development port 5173. There is no Vite API proxy configured. The transport module falls back to the local API in development and `/api/v1` in production, while a defined `VITE_API_BASE_URL` takes precedence. The tracked `frontend/.env` supplies that variable, so inspect its effective value locally before connecting. No environment-file value is reproduced here.

API startup in Development calls **AdminUserSeeder, CatalogSeeder and DemoDataSeeder**. `SeedDemoData=false` gates the demo seeder only: the catalog seeder can still save master data, and the admin seeder can promote a configured registered user. Demo reset can purge sample records. Both background workers are registered and enabled by default. Consequently `dotnet run` is an application/database operation, not a read-only inventory command. This task did not start it. Normal startup does not call `Database.Migrate`; test setup does.

Health routes `/health` and `/api/v1/health` check SQL connectivity and writable file storage. The storage health check creates/deletes a temporary file and may create its directory. Swagger is enabled in Development or through explicit `Swagger:Enabled` configuration.

## Configuration names and owners

Only names are recorded; no credentials, tokens, emails, connection values or live settings were read into this document. ASP.NET Core nested environment variables use double underscores.

| Concern | Names | Source/behavior |
| --- | --- | --- |
| Frontend build | `VITE_API_BASE_URL` | `shared/api/axios.js`; embedded at Vite build time; changing a host setting does not rewrite an already built bundle |
| Host | `ASPNETCORE_ENVIRONMENT`, `DOTNET_ENVIRONMENT`, `ASPNETCORE_URLS` | Host/launch settings; checked-in IIS `web.config` declares Production |
| SQL | `ConnectionStrings__DefaultConnection` | Infrastructure `AddDbContext` / SQL Server provider |
| JWT | `JwtSettings__SecretKey`, `JwtSettings__Issuer`, `JwtSettings__Audience`, `JwtSettings__AccessTokenExpirationMinutes`, `JwtSettings__RefreshTokenExpirationDays` | Nondevelopment startup rejects an empty/development-default/short key and missing issuer/audience |
| CORS | `CorsSettings__AllowedOrigins__0` (further array indexes as needed), `CORS_ALLOWED_ORIGINS` | API merges array settings with comma/semicolon-delimited string settings; nondevelopment requires an origin |
| Private files | `FileStorage__RootPath` | Verification storage and file-storage health check |
| Email | `EmailProvider`, `SmtpSettings__Host`, `SmtpSettings__Port`, `SmtpSettings__Username`, `SmtpSettings__Password`, `SmtpSettings__EnableSsl`, `SmtpSettings__FromEmail`, `SmtpSettings__FromName`, `SmtpSettings__FrontendBaseUrl` | Explicit SMTP or configured SMTP host selects SMTP; explicit Development provider uses the in-memory development service |
| Seed behavior | `SeedDemoData`, `ResetDemoData`, `DEALZONE_DEMO_SEED_ENABLED`, `AdminSettings__SeedAdminEmail` | Development startup behavior described above; production baseline seed SQL is a separate manual operation |
| Jobs | `BackgroundJobs__EnableOfferExpiryJob`, `BackgroundJobs__EnableTokenCleanupJob`, `BackgroundJobs__OfferExpiryIntervalSeconds`, `BackgroundJobs__OfferExpiryBatchSize`, `BackgroundJobs__TokenCleanupIntervalHours`, `BackgroundJobs__TokenRetentionDays` | `BackgroundJobOptions` and the two hosted services |
| Other source configuration | `RateLimiting__*`, `PricingSettings__VatRate`, `Marketplace__AllowedCategoryCodes__0`, `Swagger__Enabled`, `AllowedHosts`, `Serilog__*` | Bound sections in appsettings, API/Infrastructure registration and options classes |
| Isolated SQL tests | `DEALZONE_TEST_SQL_CONNECTION`, `DEALZONE_TEST_SQL_SERVER`, `DEALZONE_TEST_SQL_APPROVAL` | Test guard only; not ordinary application connection selection |

Tracked examples: `backend/.env.production.example`, `frontend/.env.example`, `frontend/.env.production.example`. ASP.NET Core does not have a repository dotenv-loader registration; a backend `.env` example describes names to supply through the host, not a file automatically loaded by the API. Root `.gitignore` excludes local environment files, databases, builds, uploads, logs and `scratch/`; an already tracked `.env` remains tracked despite ignore rules.

## CI, hosting and SQL script inventory

No repository GitHub Actions workflow, other CI pipeline, container build/compose file or publish profile was found. Repository documentation describes **Vercel for the SPA and MonsterASP/IIS for the API**. No hosting account, deployment history or production runtime was inspected.

| Surface | Repository fact | Operational limit |
| --- | --- | --- |
| `frontend/vercel.json` | All-path SPA rewrite to `/index.html`; immutable `/assets/` caching | No backend proxy is defined here. A separately hosted API needs the correct build-time base URL and API CORS configuration. |
| API `web.config` | Framework-dependent `dotnet .\DealZone.Api.dll`, AspNetCoreModuleV2/in-process, Production, 10 MiB request limit | Hosted runtime availability, native image libraries, writable storage and actual settings remain unverified. |
| Publish guides | `dotnet publish ... -c Release -o backend/publish`, with `--no-self-contained` explicit in the MonsterASP guide | Reviewed as text only; no publish, cleanup, upload or restart command was run. |
| Canonical EF source | **23 migrations**, `20261030143637_InitialCreate` through `20261119191747_AddOptionalProfileAvatar` | Source count is not deployed migration history. |
| `DealZone_Full_Idempotent_Migrations.sql` | **22 distinct migration IDs**, ending `20261115145251_AddEmailVerificationTableAndPreferredLanguage` | Omits Avatar. Contains `RemoveTendersAndSyncModel` and legacy table drops. “Idempotent” does not guarantee data preservation. |
| `backend/deploy/add-profile-avatar.sql` | Mentions the Avatar migration | Separate patch; not proof of safe composition with every existing database or older deployment script. |
| `backend/deploy/migrate-production.sql` | **12 distinct migration IDs**, latest mentioned `20261109235010_AddOfferWithdrawalAndRfqSequence` | Older partial surface; not a current complete deployment baseline. Counts here are literal ID inventories, not schema-equivalence verification. |
| Baseline seed / repair SQL | `DealZone_Production_Baseline_Seed.sql`, `Migration17_Repair_v2.sql`, historical `backend/docs/migrations/` scripts | Separate state-changing tools; applicability and preservation review belong to P5-01/P5-04. No SQL was executed. |

The root deployment guides and readiness/audit reports describe historical rollout instructions. In particular, the readiness and final audit reports are dated **2026-11-13** and do not certify this dirty worktree. Use this inventory and the current ledger for status. Production settings, representative query plans, surviving legacy data/backups, recovery rehearsal and a release decision remain open under P5/P6/P7. P0-02 completion here closes the repository inventory, not those operational gates.
