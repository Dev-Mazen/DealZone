# Frontend ownership and module boundaries

P2-01 repository inspection and working conventions, **2026-11-28 (Cairo)**, `main` at `39d5ac6` with existing changes. This documents current JavaScript/JSX ownership and explicit exceptions. It introduces no runtime change, file movement, new dependency or TypeScript implementation. See the [environment baseline](ENVIRONMENT_BASELINE.md), [test inventory](FRONTEND_TESTS.md) and [execution ledger](REFACTORING_EXECUTION_LEDGER.md).

## Observed module graph

An AST inspection using the installed Espree parser covered **126 JavaScript/JSX files** and their literal static imports, re-exports and dynamic imports. It found **zero unresolved local imports** and **zero imports from pages into lower-level modules** (excluding `App.jsx`, which composes pages). Starting at `main.jsx`, **96 JS/JSX modules** are referenced. This graph includes declared lazy imports even when their component is not mounted; it is not a runtime coverage or tree-shaking measurement.

There are **40 non-test page files** and **20 TypeScript files** under `types/` and `styles/tokens/`. None of those TypeScript files is referenced by the application import graph. They remain existing scaffolding; do not treat their guides as approval to introduce TypeScript or as proof that the token files drive the UI.

Only `shared/api/axios.js` imports Axios. No source `fetch(...)` call was found. React Query, services and the existing stores already provide the main state/transport boundaries. Runtime imports include React, React Router, TanStack Query, Axios, Zustand, React Hook Form, Zod and Lucide. There is no runtime import of i18next, react-i18next, Motion or shadcn/ui; i18next packages are declared in the manifest but the active translation hook is custom.

## Ownership rules

The table describes where future changes belong. Existing exceptions are named below; this is not a claim that all files already follow an ideal dependency direction.

| Surface | Owns | Allowed collaboration / limits |
| --- | --- | --- |
| `main.jsx` | React root, StrictMode, global CSS, initial document language/direction | Boots `App`; contains no feature workflow or transport operation |
| `App.jsx` | Actual route declarations, lazy page composition, QueryClient defaults, initial session rehydration and session-expiry coordination | Uses auth service/store and layout; routes stay compatible. Backend authorization remains authoritative. |
| `pages/` | Route params/navigation, feature queries and mutations, permission presentation, form drafts/validation, success/error outcomes | Uses service functions, existing hooks and UI/feature components. Feature-specific totals, workflow states and request mapping remain explicit. |
| `components/layout/` | Shell, public/authenticated layouts, navigation, mobile/sidebar presentation | Composes UI and feature-aware session/notification behavior; does not become an owner of catalog/RFQ/deal business rules |
| `components/ui/` | Reusable controls and presentation: labels, errors, loading/disabled states, focus and portal behavior | Prefer props/events and common hooks for locale. Do not introduce feature HTTP or company workflow dependencies into a new primitive. Existing `Avatar` is an explicit exception. |
| `components/composite/` | Reusable interaction groups such as search, filters and uploads | Owns local interaction state and callbacks; domain requests stay with their page or a named feature component |
| `components/catalog/`, `components/negotiations/` | Reusable feature workflows such as direct purchase and negotiation submission | May call their feature service, invalidate query data and navigate. Keep them distinct from generic UI primitives. |
| `shared/api/services/` | Endpoint path/method, request serialization, multipart setup, response-data extraction | Uses the shared transport; no JSX, router redirects, translated UI messages, Zustand writes or hidden feature-cache policy |
| `shared/api/axios.js` | API base URL, token persistence, authentication/language headers, concurrent refresh queue and normalized failures | Central network behavior; characterize refresh/retry and idempotency before changing it. Session-expiry event is handled by `App`. |
| TanStack Query in pages/feature components | Server-resource cache, loading/error state, mutations and the affected invalidation/update | Use existing endpoint-specific keys; include relevant IDs/filter inputs. Do not copy server lists into Zustand. Full key standardization is P2-03/P3-04. |
| `store/authStore.js` | Current-user/session snapshot and authenticated/loading presentation state | User data originates from auth responses. It is not a separate authorization authority or a cache for commercial lists. |
| `store/uiStore.js`, toast store | Language, shell toggles and transient notifications | Local UI state; not backend resource storage. The toast store currently lives in `hooks/useToast.js`. |
| Component-local state / React Hook Form | Form draft, touched/validation state, modal/discard state and pending interaction | Keep it close to the feature. A new resource key resets its form; background refresh must not silently discard entered values. |
| `shared/validation/` | Reused client-side Zod schemas and field rules | UX validation complements backend validators. Preserve field names, conversion rules, messages and backend request contracts. |
| `hooks/useTranslation.js` and `uiStore` | Current dictionary lookup/fallback/interpolation and language/direction changes | Follow current locale behavior; no i18next migration or bulk copy rewrite is implied. |
| `utils/`, `constants/` | Pure formatting/normalization/status helpers and shared constants | Avoid a dependency on pages or feature transport. Route constants are currently partial; `App.jsx` defines the mounted routes. |
| `styles/globals.css`, component CSS/classes | Active Tailwind theme, layout, typography, responsive/motion presentation | Preserve brand and RTL/LTR behavior. Mapping/consolidating CSS and unused TS token scaffolding belongs to P2-02. |

## Current flows traced from source

**RFQ offer:** `App.jsx` mounts `SubmitOfferPage`. The page reads `rfqId`, uses `rfqService.get` and `catalogService.getUnits` through React Query, and checks UI permissions/status. Once metadata is available it mounts the keyed form with synchronous RFQ defaults. React Hook Form plus `offerSchema` handles the draft; the form converts the existing request fields and invokes `offerService.create`. Successful submission navigates back to RFQ detail. Seven existing page tests cover its loading/default/refresh/navigation/guard/payload behavior. Do not move this feature mapping into generic inputs or Axios.

**Supplier products:** `SupplierProductsPage` owns category/unit/product queries and the page filters. Its local `ProductDrawer` owns an opening-state snapshot, draft, validation, discard handling and create/update calls. Catalog invalidation is explicit. The drawer key selects a new edit/create/duplicate draft. Five focused tests cover the approved initialization/lint repair. The older large page rewrite still has its own broader review scope; this architecture document does not accept that rewrite as a completed feature review.

**Profile/avatar:** `ProfilePage` owns the editable draft, file preview lifecycle, save selection and feedback. `authService.updateProfileAvatar` serializes multipart data; transport attaches credentials. On success the page updates the current-user snapshot and cached company members, with an identity check before applying a result. `Avatar` reads the authenticated user's latest identity and resolves image URLs. Preserve those paths until a named identity/UI slice has equivalent coverage.

**Session boundary:** `App` rehydrates via refresh/profile service calls. Transport queues concurrent unauthorized requests during refresh and emits `auth:session-expired` on failed recovery. `App` then clears QueryClient, clears the user and redirects. Navbar logout also clears cached queries and authentication state. `authStore.clearAuth` alone does not clear React Query; callers must retain the existing cache-clearing coordination. The exhaustive concurrent-refresh/private-cache contract is still P2-03/P3-04, not verified by this documentation review.

## Existing exceptions and unresolved facts

| Finding from code | Treatment in this slice / follow-up |
| --- | --- |
| `components/ui/Avatar.jsx` imports the API base URL and auth store | Keep the feature-aware identity behavior explicit. Any future presentation-only extraction must preserve current-user updates, fallback initials and URL handling. No extraction here. |
| Navbar queries notification counts, calls logout and clears session/cache; layouts/Sidebar consume stores | These are feature-aware shell components. Record that responsibility rather than falsely describing the entire shell as pure presentation. P3-03 owns later navigation/session changes. |
| Purchase/negotiation modals call services and invalidate queries | Expected for named feature components. Their mutation/idempotency and permission behavior must remain covered when reused. |
| Two form-control families exist: `Input`/`Textarea`/`Select` and `FormControls` | No canonical merger is selected yet. P3-02 must compare label/error/focus/loading semantics and actual callers after P2-02/P2-03. |
| `constants/routes.js` contains values without matching current routes, e.g. `SUPPLIER_PRODUCTS='/supplier/products'`; the mounted supplier page is `/catalog/my-products` | Record drift; do not automatically rewrite URLs. P3-03 must check callers and redirects before any route consolidation. |
| `CatalogPage` has a lazy declaration but `/catalog` redirects to `/marketplace`; `/button-test` is DEV-only | An import graph alone cannot prove a route is used or public. No page deletion or route exposure change here. |
| Hard-coded Arabic/English branches and English-only labels coexist with dictionaries | Preserve current copy. P3-10 owns locale checks; commercial/legal wording remains the separate C-01 task. |
| Query keys and invalidation are distributed across callers | Record current examples: `['rfq', rfqId]`, `['catalog', 'units']`, `['catalog', 'my-products']`, `['company', 'members']`. No mass rename or new key factory here. |
| Some profile, purchase and supplier form mapping/validation is local | Local ownership can be appropriate for a workflow. Extract only a demonstrated common behavior with tested contract parity. |
| Type/token scaffolding guides describe TS as a source of truth | They are inactive in the current JS import graph. The [P2-02 inventory](UI_THEME_INVENTORY.md) now records effective CSS and preserves the inactive scaffolding; no TS token migration was made. |

## Applying the conventions

For a later implementation, select one feature/control and its actual callers. Record the existing route, request shape, cache keys and relevant Buyer/Supplier/admin/verification conditions before changing it. Keep lower-level modules independent of pages, reuse the shared transport, and test the affected draft, error, keyboard and locale behavior. Change only the smallest demonstrated duplication or boundary problem; no page moves or abstractions are required merely to match a directory diagram.

This P2-01 slice is **verified for the source inventory and documented ownership conventions**. No module was refactored, and the listed exceptions remain visible. Previous component/browser results establish only their named cases; documentation work does not extend accessibility, API or security coverage. The [P2-02 theme/RTL inventory](UI_THEME_INVENTORY.md) and narrow font consolidation subsequently passed their named checks. The next dependency step is **P2-03**, characterizing API/query/auth/validation contracts before related refactors. Source edits in those tasks must follow their own evidence and acceptance checks.
