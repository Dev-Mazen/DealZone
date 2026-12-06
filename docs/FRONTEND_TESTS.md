# Frontend test foundation

Latest verification on 2026-11-28 at `main`, `39d5ac6`, with the existing uncommitted application changes.

Run from `frontend/`:

```powershell
npm ci
npm test
npm run lint
npm run build
```

`npm test` runs the existing Node contract runner and then Vitest. Either failure produces a nonzero exit. `npm run test:contracts` and `npm run test:components` run the two parts independently. Retain the repository lockfile; the 2026-11-28 verification used `npm test` after four P3-02 input regressions, six P3-03 route/navigation cases, and three P3-04 cancellation cases: **5/5 contract groups and 254/254 Vitest tests in 17 files**, with no skipped tests. Production build and browser checks are being rerun after the P3-04 slice. ESLint reported **0 errors and 100 existing warnings** in the earlier full check; P3-02 and the P3-03 navigation components separately passed focused ESLint.

## Inventory and boundaries

| Automated JSX suite | Coverage |
| --- | --- |
| `components/animations/EntranceAnimation.test.jsx` | Intersection observer, delay and motion preferences |
| `components/animations/PageTransition.test.jsx` | Visible content, mount behavior and wrapper classes |
| `components/composite/FilterPanel.test.jsx` | Filter selection, active chips and actions |
| `components/composite/SearchBar.test.jsx` | Typing, debounce timing, clearing, focus and keyboard actions |
| `components/layout/Container.test.jsx` | Container rendering and variants |
| `components/ui/Badge.test.jsx` | Badge rendering and variants |
| `components/ui/Button.test.jsx` | Button interaction, loading and accessibility attributes |
| `components/ui/Card.test.jsx` | Real Card component rendering and variants |
| `components/ui/Input.test.jsx` | Input interaction, validation display and password visibility |
| `components/ui/Modal.test.jsx` | Portal rendering, sizes, Escape, close actions and scroll locking |
| `pages/catalog/SupplierProductsPage.test.jsx` | Initial edit/duplicate/create values, discard/reopen/revert behavior, English/Arabic drawer direction and update payload |
| `pages/offers/SubmitOfferPage.test.jsx` | First form commit contains all prices; waits for unit metadata; preserves edits on refresh; resets for a new RFQ; complete submit payload and navigation; permission/status guards |
| `shared/api/axios.test.jsx` | Real interceptor headers, concurrent refresh/replay, failures, mutation limits, normalization and service serialization |
| `components/layout/Navbar.cache.test.jsx` | Real Navbar notification query forwards AbortSignal; QueryClient clearing aborts/discards the private count |
| `pages/notifications/NotificationsPage.cache.test.jsx` | Actual list query forwards its signal/filter and cache clearing aborts the private list |
| `App.contract.test.jsx` | Actual App query/mutation defaults and session-expiry cache/user clearing |
| `App.navigation.test.jsx` | Actual App visitor/company/admin route guards, public Arabic drawer keyboard handling and authenticated sidebar state |

Paths in this table are relative to `frontend/src/`. The original ten suites contain 207 tests; two focused page suites add twelve regressions, P2-03 adds 22 transport/App contract tests, and P3-02 adds four stable-ID, accessible-description and keyboard password-control regressions, and P3-03 adds six route/mobile-navigation tests, and P3-04 adds three cancellation/cache tests. See [API/session/cache contract](API_CLIENT_CONTRACT.md) for transport coverage and limits.

The following files are deliberately outside Vitest:

- `EntranceAnimation.visual.test.jsx`, `PageTransition.visual.test.jsx` and `Alert.visual.test.jsx` are exported visual demonstration pages, without automated assertions. No screenshot comparison coverage is implied.
- `components/ui/Card.test.js` is an older standalone Node script that copies class-building logic. The actual Card is exercised by `Card.test.jsx`; the copied logic is not counted as application verification.
- The explicit browser scripts in `frontend/tests/*.browser.mjs` and `docs/performance/` run separately. P3-02/P3-03 production-build scripts use only local synthetic API fixtures; the SQL browser script requires its isolated environment and is never launched by `npm test`.

Vitest uses jsdom with two workers and explicit JSX discovery in `frontend/vitest.config.js`. Shared setup installs DOM matchers and cleans up the DOM and timers after each case. Fake timers are confined to timing assertions; those tests advance timers within React `act`. Interactive search tests use real timers. No timeout increases, skipped assertions, global `vi` shim or application component changes were needed to repair the previously unexecuted ten suites.

## Recovery findings

The interrupted first run recorded 180 passing and 27 failing tests. Failures came from fake timers blocking asynchronous interaction/polling, an omitted `vi` import, outdated transition expectations, ambiguous filter-chip queries and querying the render container for a portal attached to `document.body`. Repairs retain the existing component behavior and assertions appropriate to each interaction.

The new page regression tests stub service boundaries and run the actual forms, query client, router and validation code. They do not establish backend authorization, live database performance or production readiness. The existing isolated SQL verification is recorded separately in [RUNTIME_SQL_REPORT.md](RUNTIME_SQL_REPORT.md).
