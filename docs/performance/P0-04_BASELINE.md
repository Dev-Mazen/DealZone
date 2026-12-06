# P0-04 performance baseline — DealZone

**Date:** 2026-11-27 (Cairo); completes the interrupted 2026-11-20 frontend capture. **Checkout:** `main` at `39d5ac6` with the existing dirty worktree. This describes the built tree, including existing uncommitted feature changes. The [Execution Ledger](../REFACTORING_EXECUTION_LEDGER.md) tracks status. **Frontend scope: verified**, with all 72 planned samples recorded. Production behavior, live API and SQL Server performance are not established.

## Evidence basis

- **Historical:** the 2026-11-07 [performance report](../performance_optimization_report.md) records prior splitting, memoization and image work. Its chunk sizes and reduction percentages are estimates, and its metric targets do not demonstrate measured results. It references the historical FID metric. The discovery and audit-closure work reported successful builds but no comparable field vitals, live API timing, trace, SQL plan or load test. The ledger's previous Vite runs are build snapshots with different timing conditions.
- **Current repository:** `frontend/vite.config.js` defines manual vendor chunks; `frontend/src/App.jsx` lazy-loads pages, uses Suspense and sets React Query defaults. The Playwright install from `scratch/avatar-browser` is available and was reused. The backend has Serilog request logging and health checks in `backend/src/DealZone.Api/Program.cs`; neither supplies a latency distribution by itself. No approved staging instance, field telemetry or representative SQL trace was supplied. No live server or database was probed.
- **Current output:** [browser harness](p0-04-browser.mjs) and [raw evidence](p0-04-browser-results.json). The JSON contains only timing and byte counts, hashed build-file identities, synthetic API route shapes/status/size summaries, and fixed test conditions. It stores no request headers, response bodies, browser traces, customer records or credentials.

## Reproduce the local run

Use a quiet Windows workstation, the same checkout and lockfile and the same headless Chrome and Playwright versions. The completed capture used Windows 11 Pro x64 build 26100, Intel Core i7-6820HQ, about 15.85 GiB visible RAM, Node v22.16.0, Vite 8.3.6, Playwright 1.65.1 and Chrome **158.0.8127.38**. The SHA-256 of `frontend/package-lock.json` was `332296e7ec111795ad8e72d35b203828995b8db47ae226fe9430d67b8a56578b`. The interrupted November 20 attempt used Chrome 157.0.8103.79 and produced no retained JSON; none of its partial samples are mixed into this result.

```powershell
# Run from the DealZone repository root. Use existing local dependencies.
$outDir = Join-Path ([IO.Path]::GetTempPath()) ('dealzone-p004-' + [Guid]::NewGuid().ToString('N'))
New-Item -Path $outDir -ItemType Directory | Out-Null
Push-Location frontend
try {
    $env:VITE_API_BASE_URL = '/api/v1'
    1..3 | ForEach-Object {
        $timer = [Diagnostics.Stopwatch]::StartNew()
        & .\node_modules\.bin\vite.cmd build --outDir $outDir --emptyOutDir
        $exit = $LASTEXITCODE
        $timer.Stop()
        if ($exit -ne 0) { throw "Build failed with exit code $exit" }
        "Build $_ wall time: $($timer.ElapsedMilliseconds) ms"
    }
} finally { Pop-Location }
$env:DEALZONE_PLAYWRIGHT = (Resolve-Path -LiteralPath 'scratch/avatar-browser/node_modules/playwright').Path
$env:DEALZONE_CHROME = 'C:\Program Files\Google\Chrome\Application\chrome.exe'
node --check docs/performance/p0-04-browser.mjs
$output = Join-Path ([IO.Path]::GetTempPath()) 'dealzone-p004-comparison.json'
node docs/performance/p0-04-browser.mjs $outDir $output 3
```

Vite uses the project configuration and writes only to the generated temporary output directory. The relative `/api/v1` base is a process-local override for the lab build. The measurement server binds to loopback, serves the production output with gzip level 6 and serves deterministic synthetic JSON at `/api/v1`. No request is forwarded: the browser's external proxy rejects requests and cannot start a tunnel, and its host resolver blocks non-loopback names. Third-party fonts were unavailable by design. These are measurements of the built frontend under controlled synthetic responses; API processing, DNS/TLS, real network/CDN, and third-party font costs are outside the run.

### Browser test conditions

| Class | Viewport and device profile | Network / CPU |
| --- | --- | --- |
| Desktop | 1366 × 900, DPR 1, desktop input | 20 ms latency, 20 Mbps down / 10 Mbps up, CPU 1× |
| Mobile emulation | 390 × 844, DPR 2, touch, Chrome mobile rendering on the same workstation | 80 ms latency, 4 Mbps down / 1.5 Mbps up, CPU slowdown 4× |

All scenarios use headless Chrome, English/LTR and UTC; mobile is emulated rather than physical hardware. CDP applies the network and CPU settings per page. One unrecorded public run per profile primes the host process. Run three repetitions sequentially, in the same scenario order. Each scenario/profile/repetition gets a fresh browser context, a cold page with no asset cache, then a second tab in the same context after exercising the cold journey. The second tab can reuse the warmed HTTP cache for hashed assets; HTML/API are `no-store` and in-memory React Query starts fresh on each page. Service workers are blocked. This warm case is an HTTP-cache comparison, not a persistent authenticated session or same-tab route-cache experiment. Keep the number, ordering, filters, Chrome version and fixture distribution fixed for comparisons.

### Journeys and synthetic workload

API paths below are relative to `/api/v1`. Protected first visits also call `GET /auth/me` and the signed-in shell reads `GET /notifications/unread-count`. Use the new-session and browser conditions above for every row. All roles, records and text are synthetic. No competitor records are exposed to the Supplier persona and no buyer/supplier capabilities are combined.

| Journey and why | Route, role and measured end point | Required API and fixture distribution |
| --- | --- | --- |
| Catalog entry and browse: public discovery | `/marketplace`, guest; first product visible, then **Show more** displays card 13 | `GET /catalog/categories` and `GET /catalog/products`; 36 products across six categories and four suppliers (24 fixed, 12 negotiable), 12 initially displayed. Product information comes from those cards: no standalone product-detail page or `getProduct` call is wired into this route. `GET /catalog/products/{id}` is a future live API probe only. |
| RFQ discovery and opening details: main supplier procurement entry | `/rfqs` → `/rfqs/:rfqId`, verified Supplier Sales Manager; first listing and first detail title | `GET /rfqs`, `GET /rfqs/{id}`, `GET /rfqs/{id}/offers/mine`. 24 RFQs in fixtures; 18 published are discoverable, six closed are excluded. Three lines per RFQ, first own-offer response is empty. Future API comparison also covers Buyer `GET /rfqs/mine` and owned `GET /rfqs/{id}/offers`. |
| Offer submission: core supplier write | `/rfqs/:rfqId/submit-offer` → RFQ detail, verified Supplier Sales Manager; first input rendered, then submit to detail title | `GET /rfqs/{id}`, `GET /catalog/units`, synthetic `POST /rfqs/{id}/offers`, detail refetch / own-offer read. Three priced lines, six unit records, controlled commercial terms and one fake submission per page. The stub only changes in-process fixture state. |
| Negotiation history: structured counteroffer workflow | `/negotiations` → `/negotiations/:negotiationId`, verified Buyer Procurement Manager; first listing and third revision rendered | `GET /negotiations/mine`, `GET /negotiations/{id}`; 12 negotiations, eight pending and four accepted, three revisions per detail. No accept/counteroffer write was timed. |
| Deals listing and detail: fulfillment and read fan-out | `/deals` → `/deals/:dealId`, verified Buyer Procurement Manager and participant; first deal and detail title | `GET /deals/mine`, `GET /deals/{id}`, `GET /deals/{id}/shipments`, `GET /deals/{id}/reviews` for the completed detail. 16 deals across four statuses, one line in the selected detail and empty shipment/review fixture arrays. |
| Sign-in and dashboard entry: shared authenticated entry path | `/login` → `/dashboard`, starts signed out, then verified Buyer Procurement Manager; sign-in form, then greeting and first deal row | Synthetic `POST /auth/login`, `GET /auth/me`; dashboard's Buyer RFQ/received-offer pages and counts, deals pages and counts, negotiations and unread count. `pageSize=5` recent rows, `pageSize=1` counts, up to 50 negotiations. Supplier dashboard fan-out is a separate future comparison. |

### What the browser numbers mean

- Initial readiness is navigation start to the selected visible marker plus two animation frames. Follow-up starts immediately before the Playwright click attempt and ends at the row, route or form result marker plus two frames; it includes click actionability/dispatch time and excludes form filling. Neither is server latency. A further 500 ms after each marker collects nearby resource, LCP and CLS observations; the readiness timer excludes that collection window. Follow-up counts only resources whose fetch start falls after the recorded action.
- Resource Timing's `decodedBodySize` is raw body bytes, `encodedBodySize` is encoded body bytes, and `transferSize` is the browser-reported transfer estimate including header overhead, with zero for a cache hit. Resource Timing sums exclude HTML, images, fonts, and JSON from JavaScript/CSS totals. No service or proxy/CDN defaults are inferred. The JSON includes individual file paths by stage and the static manifest's raw/gzip bytes. Gzip values are not Brotli sizes.
- FCP, LCP and CLS are **synthetic navigation-window observations**, including any early shell/skeleton paint. CLS uses the largest session-window sum excluding recent input. The script does not claim Lighthouse, field INP or full-session CLS. Generic field p75 references are **LCP ≤2.5 s, INP ≤200 ms, CLS ≤0.1**, by mobile and desktop. Lighthouse TBT, if collected, is a lab proxy for interaction responsiveness and is not INP. No DealZone release budgets have been set. [Google Web Vitals guidance](https://web.dev/articles/vitals)

## Completed local results

The harness exited **0** after **72/72** samples: six journeys × two profiles × two cache states × three repetitions. Capture ran from **22:31:42 to 22:36:28 Cairo** on November 27 (`20:31:42`–`20:36:28` UTC). Every selected initial and follow-up marker was reached. The harness rejects page errors and unmapped API routes; none occurred. Its 412 synthetic requests, including priming, covered 18 method/path/status combinations with expected 200/201 responses. This is successful fixture traffic, not a live API failure-rate measurement.

Validation confirmed all 72 expected keys are unique, every timing is finite, every referenced JS/CSS file exists in the captured manifest, and every group contains exactly three samples. Three temporary production builds passed, each transforming 2,362 modules. The final build reported 1.78 s (2,712 ms including the command wrapper); these build times are separate from browser readiness.

### Readiness by journey

Values are **median milliseconds (minimum–maximum)** across three repetitions per cell. Follow-up meanings are defined in the journey table above. Three observations describe this small lab sample; they do not support a useful tail-latency or field p75/p95 claim.

| Profile / journey | Initial cold | Initial warm | Follow-up cold | Follow-up warm |
| --- | ---: | ---: | ---: | ---: |
| Desktop / Catalog | 1157 (1129–1159) | 1022 (1003–1063) | 80 (80–109) | 95 (80–97) |
| Desktop / RFQs | 1122 (1119–1139) | 1003 (999–1062) | 81 (79–111) | 79 (77–81) |
| Desktop / Offer | 1128 (1094–1135) | 1005 (1000–1011) | 1229 (1209–1248) | 1222 (1111–1254) |
| Desktop / Negotiations | 1102 (1099–1106) | 1020 (981–1092) | 98 (96–99) | 111 (98–113) |
| Desktop / Deals | 1115 (1085–1121) | 990 (976–1010) | 97 (93–103) | 108 (80–112) |
| Desktop / Sign-in | 674 (662–681) | 552 (533–560) | 456 (452–461) | 419 (332–462) |
| Mobile / Catalog | 2902 (2671–3171) | 2393 (2307–2722) | 493 (449–572) | 446 (426–496) |
| Mobile / RFQs | 3640 (3128–3700) | 2981 (2888–3227) | 257 (233–305) | 238 (238–290) |
| Mobile / Offer | 3284 (3238–3368) | 2717 (2626–2947) | 1851 (1773–1862) | 1738 (1732–2298) |
| Mobile / Negotiations | 2851 (2802–3326) | 2668 (2609–2956) | 396 (333–429) | 430 (402–491) |
| Mobile / Deals | 3489 (3358–3640) | 3134 (3063–3674) | 260 (238–282) | 258 (251–286) |
| Mobile / Sign-in | 2221 (2149–2577) | 1740 (1689–1906) | 2389 (2301–2558) | 2311 (2167–2397) |

### Early paint and layout observations

FCP/LCP cells are medians in milliseconds; CLS cells are the **maximum** observed score per cache state. These observations end shortly after initial readiness, before the follow-up action. In particular, an early RFQ skeleton can be the reported LCP long before the selected listing appears; LCP and readiness measure different events.

| Profile / journey | FCP cold / warm (ms) | LCP cold / warm (ms) | Max CLS cold / warm |
| --- | ---: | ---: | ---: |
| Desktop / Catalog | 260 / 156 | 708 / 648 | 0 / 0 |
| Desktop / RFQs | 256 / 172 | 340 / 172 | 0.00139 / 0 |
| Desktop / Offer | 252 / 172 | 344 / 180 | 0.00139 / 0.00139 |
| Desktop / Negotiations | 252 / 164 | 372 / 208 | 0.00139 / 0.00139 |
| Desktop / Deals | 268 / 144 | 356 / 160 | 0.00139 / 0.00139 |
| Desktop / Sign-in | 280 / 152 | 324 / 204 | 0 / 0 |
| Mobile / Catalog | 1204 / 844 | 2720 / 2344 | 0 / 0 |
| Mobile / RFQs | 1220 / 872 | 1296 / 872 | 0 / 0 |
| Mobile / Offer | 1220 / 824 | 3068 / 2532 | 0.15573 / 0.14631 |
| Mobile / Negotiations | 1152 / 868 | 2816 / 2568 | 0.00485 / 0 |
| Mobile / Deals | 1176 / 892 | 3456 / 3084 | 0.00485 / 0 |
| Mobile / Sign-in | 1256 / 840 | 1504 / 1072 | 0 / 0 |

### Build and route bytes

The manifest has **104 files**, including **74 JS files** (1,129,147 raw bytes; 361,818 gzip bytes) and **one CSS file** (104,310 raw bytes; 17,912 gzip bytes). These totals include all routes, not just initial navigation. Compression here is the harness's gzip level 6; Vite's displayed size estimate can differ.

The following request counts and byte values were identical across both profiles and all three repetitions. KiB is 1,024 bytes. Initial JS encoded sizes describe bodies, including those served from cache. Transfer sizes include Resource Timing's header estimate. All initial CSS requests were 101.9 KiB raw / 17.5 KiB gzip, with 17.8 KiB cold transfer and zero warm transfer; follow-up actions fetched no additional CSS.

| Journey | Initial JS raw / gzip (KiB) | Cold JS transfer (KiB) | Warm JS transfer (KiB) | Warm JS cached / requested | Follow-up JS transfer cold / warm (KiB) |
| --- | ---: | ---: | ---: | --- | --- |
| Catalog | 474.4 / 153.4 | 158.1 | 0 | 16 / 16 | 0 / 0 |
| RFQs | 452.2 / 146.7 | 151.1 | 0 | 15 / 15 | 8.8 / 0 |
| Offer | 574.8 / 184.1 | 190.0 | 0 | 20 / 20 | 9.3 / 0 |
| Negotiations | 446.9 / 145.3 | 149.4 | 0 | 14 / 14 | 9.2 / 0 |
| Deals | 454.7 / 147.2 | 151.3 | 0 | 14 / 14 | 9.4 / 0 |
| Sign-in | 565.7 / 180.4 | 184.2 | 0 | 13 / 13 | 10.7 / 0 |

Build manifest fingerprint: `b73d400a6cdb8bd24ac3ef4befc07b9e679811cb8154cd670469ff9bf7fa532e`. Raw evidence SHA-256: `fbbdff2b3bd60ce0910780d242c0fdc7ec00fcba5ac2572f553906c364049c0b`.

### Follow-up candidates and limits

- Mobile RFQ and deal entry had the largest cold readiness medians (3,640 and 3,489 ms). Offer entry was 3,284 ms with observed CLS maxima of 0.15573 cold and 0.14631 warm. These are candidates for a focused rendering/layout investigation with the same harness; the current evidence does not attribute the cost to a component, API or query.
- Warm hashed assets were served from the browser cache, yet mobile readiness remained 1,740–3,134 ms by journey median. Rendering, application initialization, fixtures, throttling and the readiness marker all contribute. The run does not isolate any one cause or prove that changing bundle splitting will improve it.
- Supplier dashboard, Arabic/RTL, physical devices, images at production scale, live fonts and the full-session interaction/layout experience are outside this capture. No release budget or optimization result is asserted. A later comparison must use the same manifest/workload and conditions, or establish a new baseline when Chrome, hardware or dependencies change.

## Live API and SQL evidence still pending

**Later functional verification:** after this frontend capture, isolated SQL migration, integration and browser checks passed; see the [SQL runtime report](../RUNTIME_SQL_REPORT.md). Those checks resolve the local test-isolation prerequisite, but collect no API latency distribution, SQL plan/IO or load baseline. The missing performance metrics below remain unmeasured.

| Metric | Status and reason |
| --- | --- |
| Real API p50/p95, failure rate, response sizes and concurrency/load behavior | **Not Measured** — no approved safe running API with representative isolated data. Stub JSON bytes, fixture status codes and browser timings above cannot substitute for backend measurements. |
| SQL duration, statement count, actual plans, logical reads and contention | **Not Measured** — no SQL connection was made during the frontend capture. Later isolated functional checks did not collect query performance evidence. |
| Lighthouse score/TBT | **Not Measured** — no existing Lighthouse runner was located; browser observers provide the available local evidence without adding tooling. |
| Real-user mobile and desktop vitals, including INP | **Not Measured** — no approved field collection or authorized field telemetry; synthetic runs cannot supply it. |
| Dedicated product detail endpoint and backend writes | **Not Measured** — no standalone catalog detail journey in the UI; the offer POST here is synthetic. Live product-detail and transaction measurements require an approved backend environment. |

When a representative backend becomes available in a separately approved environment, use the same route and role mix, with a versioned synthetic manifest. First reproduce the baseline counts; then define a separate scale workload including skewed company/catalog distributions, commonly filtered categories and RFQ statuses, a published RFQ with many competing private offers, varied negotiation revision depths, and a completed deal with shipments/reviews. Never mix the two datasets in a comparison. Record manifest row counts and skew, application and SQL versions, storage/instance size, network and TLS, environment revision, connection pool and process/cache state, schedule and any background activity. Do not flush the SQL cache on a shared target.

For each GET above, including product detail and Buyer/Supplier-specific dashboard calls, run five uncounted warm-ups and at least 30 sequential recorded requests per endpoint, role and dataset; repeat three times. For login or offer writes use separate expendable fixtures with unique synthetic identities, rate-limit-aware pacing, and an operator-approved reset strategy. Separate role-denial probes and expected business rule rejections from successful traffic. Report elapsed p50/p95, bytes (encoded/decoded), status families, unexpected-failure rate, denominator, and run range; report concurrency/load only from a separately approved test.

For SQL, map the sampled requests to the EF commands from CatalogService (list/detail), RfqService and OfferService (discovery, detail, offer write), NegotiationService (list and revision details), DealService (list/detail and associated reads), and AuthService (login, profile). Capture sanitized parameter shapes, actual execution plans and indexes, estimated vs. actual rows, logical reads, CPU/elapsed time, statements per request including count queries, and relevant lock/wait evidence for write paths. Once approved, use SSMS actual plans and `SET STATISTICS IO, TIME ON` for representative query samples, paired with app-side statement counts. Match data, cache and parameters for before/after comparisons; retain only redacted artifacts. Do not infer missing indexes or N+1 from source inspection or the browser stub.
