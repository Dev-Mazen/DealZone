# Offer form layout comparison

Verified 2026-11-27 (Cairo), `main` at `39d5ac6` with the existing uncommitted changes. This is the authorized offer-form slice of P3-10/P7-05; the [frontend test inventory](../FRONTEND_TESTS.md) records the related regression coverage.

## Result and cause

The mobile offer form's initial CLS was **0.14631 in all six before samples**, and **0 in all six final after samples**. Both sets cover three cold-cache and three warm-cache loads. The desktop form remains stable, with a small pre-existing loading-brand shift of at most 0.00139.

The original form first rendered an empty pricing field array. An effect subsequently called `reset` to insert the RFQ's pricing rows, moving the already visible Commercial Terms card out of the viewport. Trace sources in the before artifact identify that card. Initializing the loaded form directly from the RFQ removed this jump. An intermediate measurement exposed a smaller shift when unit labels arrived after the form; the final form waits for both RFQ and unit metadata before mounting. Intermediate measurements are superseded by the final artifacts below.

`SubmitOfferPage` retains its permission, loading, missing-RFQ and closed-RFQ guards. Its form mounts with a key derived from the route's RFQ ID and initializes all fields synchronously. A refresh of the same RFQ preserves unsaved input; navigating to another RFQ initializes a fresh form. Request fields, numeric conversions, defaults, validation and successful navigation are covered by the focused tests and preserved.

| Profile/cache | Before CLS median (range) | After CLS median (range) | Samples per state |
| --- | --- | --- | --- |
| Mobile/cold | 0.14631 (0.14631–0.14631) | 0 (0–0) | 3 |
| Mobile/warm | 0.14631 (0.14631–0.14631) | 0 (0–0) | 3 |
| Desktop/cold | 0.00139 (0.00139–0.00139) | 0.00139 (0.00139–0.00139) | 3 |
| Desktop/warm | 0 (0–0.00139) | 0.00139 (0–0.00139) | 3 |

## Evidence and conditions

- [Before: 12 samples](offer-layout-before.json), captured afresh from the production build retained before the application fixes.
- [After: 12 samples](offer-layout-after.json), captured from the final build.
- [Arabic: four final checks](offer-layout-ar.json), one cold and one warm load per profile with the same final build. This is functional/visual coverage, not a statistical Arabic before/after comparison.
- [Runnable harness](p0-04-browser.mjs), extended to select a scenario/language and record layout-shift sources. Default full-baseline invocation still runs all six journeys. Original P0-04 raw evidence is unchanged.

Chrome 158.0.8127.38, Playwright 1.65.1 and Node v22.16.0 were used throughout. The synthetic RFQ contains three items. Desktop: 1366×900, CPU rate 1, 20 ms latency and 20,000/10,000 Kbps. Mobile: 390×844, device scale 2, CPU rate 4, 80 ms latency and 4,000/1,500 Kbps. Each profile records independent cold and warm browser-cache loads. The 500 ms post-readiness observation window and session-window CLS calculation are unchanged from P0-04.

All 28 recorded browser journeys reached the pricing form, submitted all three prices plus commercial terms, and reached the RFQ detail without uncaught page errors or unmapped API requests. Final English and Arabic checks also assert three price inputs, document direction and Tab focus from the first price to its notes field. Full-page captures for both languages and sizes were visually inspected. Some existing offer-page labels remain English in the Arabic view; translation expansion was outside the layout fix.

Reproduce from the repository root with an existing production build and the installed local Playwright/Chrome paths:

```powershell
$env:DEALZONE_PLAYWRIGHT = (Resolve-Path scratch/avatar-browser/node_modules/playwright).Path
$env:DEALZONE_CHROME = 'C:\Program Files\Google\Chrome\Application\chrome.exe'
node docs/performance/p0-04-browser.mjs $buildDir $englishOutput 3 offer
node docs/performance/p0-04-browser.mjs $buildDir $arabicOutput 1 offer ar
```

The final build command, run from `frontend/`, was `.\node_modules\.bin\vite.cmd build --outDir $after --emptyOutDir --logLevel warn` with process-local `VITE_API_BASE_URL=/api/v1` and a task-created temporary output directory. It passed after clean dependency installation. Build fingerprints and complete asset sizes/hashes are in each JSON. The before source of `SubmitOfferPage.jsx` matches `HEAD`; unrelated dirty features are included in both builds.

These controlled browser observations establish the removed loading jump for this workload. Host activity and the small sample count do not support a general speed improvement claim. Backend/API/SQL time, real-user vitals and production behavior were not measured. The server uses only synthetic in-process API responses and loopback assets, with an outbound-rejecting proxy; no account, database, email delivery or deployment was involved.
