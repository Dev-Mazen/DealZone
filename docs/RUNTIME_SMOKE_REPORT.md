# Local runtime smoke check — 2026-11-27

**Later follow-up:** the owner subsequently authorized a new isolated SQL environment. All 142 integration tests and six SQL-backed browser scenarios passed; see the [SQL runtime report](RUNTIME_SQL_REPORT.md). The findings below describe the earlier database-unavailable pass.

**Result:** the API and frontend start, and the tested access controls, validation and database-unavailable UI paths behave as expected. **Successful login and commercial workflows remain unverified.** This is a limited runtime check with a real ASP.NET Core host, not a complete integration acceptance test.

## Scope and environment

- Checkout: `main` at `39d5ac6`, preserving all existing uncommitted application changes.
- The owner confirmed that no isolated test SQL Server is currently available and instructed continuation with safe checks only.
- API: `http://localhost:5023`, environment `Testing`, direct execution of the freshly built `DealZone.Api.dll` from the API project directory. Its application services, controllers, authentication, validation, exception handling and CORS were real.
- Process-local overrides set `ConnectionStrings__DefaultConnection` to a single space. The actual DI code then leaves EF without a database provider; neither a local nor remote database can be opened through that context. No alternative database provider was installed.
- `BackgroundJobs__EnableOfferExpiryJob=false` and `BackgroundJobs__EnableTokenCleanupJob=false`; startup logs confirmed both disabled. `Testing` skips the Development-only startup seeders. `SeedDemoData` and `ResetDemoData` were also false.
- A random ephemeral JWT secret, synthetic issuer/audience and `CORS_ALLOWED_ORIGINS=http://localhost:5173` were supplied only to the API child process. Swagger was temporarily enabled. File storage was redirected to a unique Windows temporary directory for the health check's write/delete probe.
- Frontend: actual Vite development server at `http://localhost:5173`; its existing `.env` API base points to `http://localhost:5023/api/v1`, matching the HTTP launch profile. No configuration file changed.
- Browser: headless Chrome 158.0.8127.38 through the existing Playwright 1.65.1 package. Four independent browser contexts: English/Arabic × 1366×900 desktop/390×844 mobile emulation. Non-loopback browser requests were blocked. No API responses were mocked.

Ordinary `dotnet run` in Development invokes startup seeders and starts database-writing background workers. That normal database-connected launch was deliberately not used for this check.

## Checks and results

| Check | Result |
| --- | --- |
| `dotnet build backend/DealZone.sln --no-restore --verbosity minimal` | Passed; 0 warnings, 0 errors. Integration project compiled but its SQL tests were not executed. |
| `dotnet test backend/tests/DealZone.UnitTests/DealZone.UnitTests.csproj --no-build --no-restore --verbosity minimal` | 234 passed, 0 failed, 0 skipped. |
| `npm test` from `frontend/` | All 5 groups passed: formatting, API errors, schemas, permission matrix, payload construction. Existing component test files are not included by this command. |
| `.\node_modules\.bin\vite.cmd build --outDir $outDir --emptyOutDir --logLevel warn` from `frontend/` | Passed, writing only to a new temporary directory. |
| `.\node_modules\.bin\eslint.cmd . --format json --output-file $lintOutput` from `frontend/` | Failed: 4 errors and 100 warnings. All four errors are `react-hooks/refs` in `SupplierProductsPage.jsx`, lines 248, 254 (twice), 258. Existing supplier-products work preserved. |
| `GET /openapi/v1.json` | 200; document generated with 117 route paths, including `/api/v1/auth/profile/avatar`. |
| Guest `GET /api/v1/auth/me`, `/rfqs`, `/deals/mine`, `/negotiations/mine` | All 401, as expected. |
| Empty JSON `POST /api/v1/auth/login`, `/register`, `/refresh`, `/reset-password` | All 400 with field errors and `application/problem+json`, before service operations. |
| `GET /api/v1/auth/me` with malformed bearer token | 401, as expected. |
| CORS OPTIONS for login, origin `http://localhost:5173` | 204, matching `Access-Control-Allow-Origin`. |
| CORS OPTIONS for login, origin `https://untrusted.example` | 204 with no `Access-Control-Allow-Origin`; foreign origin denied browser access. |
| `GET /api/v1/health` | 503, expected for deliberately unavailable database. This does not demonstrate a broken application database. |
| `GET /api/v1/catalog/products` | 500, expected with no database provider; generic error response omitted provider details and stack trace. This does not verify a populated catalog. |

The direct HTTP pass contained **14 assertions/check cases** (including two CORS origins); all matched the expected responses. The first attempt to pass JSON formatter options through `npm run lint -- ...` failed on npm argument forwarding before analysis; the direct ESLint command above supplied the actual diagnostics.

## Browser verification with real HTTP responses

Each of the four language/device combinations passed these eight check groups (**32/32 groups**):

1. Landing page renders its heading.
2. About page renders its heading.
3. Registration form renders; no registration is submitted.
4. Guest dashboard navigation redirects to the login form.
5. Document direction is LTR for English and RTL for Arabic.
6. Login using a synthetic `.test` identity reaches the actual API, receives the deliberately induced 500, displays its generic error, stays on login, stores no access/refresh tokens and re-enables the submit button.
7. Marketplace receives actual API failure responses and shows its localized product-loading error and Retry control.
8. No uncaught JavaScript page errors occur during these journeys.

Machine-readable browser results: [runtime-safe-smoke-results.json](performance/runtime-safe-smoke-results.json). The file contains only test conditions and check outcomes, not credentials, user records, tokens or response bodies. Expected 500 responses appeared in browser network diagnostics; the page error assertion checks uncaught JavaScript exceptions, not the absence of failed HTTP requests. Retry-control presence was checked; recovery to a healthy populated catalog was not.

## Remaining work

- Establish an isolated SQL Server and verify the [test isolation procedure](REFACTORING_EXECUTION_LEDGER.md) before database-backed tests.
- Then verify schema/migration compatibility, successful login for Buyer/Supplier/Admin, permissions with actual memberships, catalog reads, RFQ/offer/manual award, negotiation, deal confirmation, avatar operations and associated writes on expendable fixtures.
- Resolve the existing supplier-products lint findings within its separately reviewed rewrite scope. The 100 warnings and unexecuted component suite remain known gaps.
- No migrations, SQL connections, seeders, emails, real account writes, deployments, commits or pushes were performed. All temporary test servers were stopped after verification.

This pass establishes startup, API plumbing and selected failure behavior. It cannot establish that all production workflows are correct.
