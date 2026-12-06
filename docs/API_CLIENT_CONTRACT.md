# Frontend API, session and cache contract

P2-03, verified **2026-11-28 (Cairo)** at `main`, `39d5ac6` with existing changes. This slice characterizes the actual shared Axios interceptors and App QueryClient defaults, fixes two reproduced queue defects, and records service/cache/validation ownership. It does not standardize every endpoint or replace backend validation/authorization.

## Transport and retry behavior

`frontend/src/shared/api/axios.js` owns the client, token storage, headers, refresh queue and error normalization. Service modules own endpoint/serialization and unwrap `response.data`; pages and feature components own query/mutation state and cache updates.

| Concern | Current behavior and evidence |
| --- | --- |
| Base URL | Build-time `VITE_API_BASE_URL` wins; fallback is local API in development and `/api/v1` in production. No URL configuration changed. |
| Headers/timeout | JSON Content-Type/Accept, bearer access token if present, `ar-EG` or `en-US` language header, 30-second timeout. Both language paths tested through actual request interceptors. |
| Tokens | Access token in memory plus localStorage; refresh token in localStorage. Successful refresh rotates both using the response. No storage migration. |
| Auth rejection | Login/register/refresh/confirmation/password endpoints are excluded from automatic refresh by existing URL matching. Five representative excluded paths tested. |
| Concurrent 401 | One refresh is shared while it is in flight; each waiting request is replayed with the new token and original serialized data. Tested concurrent read plus actual direct-purchase service call. |
| Replay limit | Each request entering refresh handling is marked `_retry` before it can join the queue. A queued replay that still returns 401 is rejected without starting a second refresh for that request. |
| Refresh failure | Initiator and queued callers both receive the standard error shape; credentials clear and one session-expiry event is emitted for the failed refresh. Tested for two concurrent callers. |
| No refresh token | Credentials clear and expiry is emitted; no refresh HTTP call is made. |
| Other transport failures | Ordinary 400/403/409/503 mutations are not automatically retried/refreshed by Axios. Tests assert one adapter attempt. |
| App query policy | Actual App defaults: stale time 60 seconds, no refetch on window focus; statuses below 500 do not retry, while network/5xx can retry twice. Actual QueryClient tests confirm one attempt for 403 and three for 503. |
| App mutation policy | Retry false. Actual mutation-cache execution test confirms one failed attempt. Automatic 401 replay is a distinct transport path and retains purchase data/idempotency key. |

Refresh uses the existing separate `axios.post` call. This slice does not add a refresh timeout or change its endpoint, headers or request shape. A final 401 after replay is returned as an error; existing automatic session expiry occurs on missing refresh credentials or refresh failure, not every rejected replay. Delayed original 401s arriving after a completed refresh, logout/account-switch races during refresh, cancellation classification and every excluded endpoint variant are not exhaustively characterized here.

## Reproduced defects and narrow fixes

The initial 18 transport tests passed **16** and failed **2** on the original source:

1. The queued request's `_retry` flag was set only for the refresh initiator. A still-unauthorized queued replay performed a second refresh. Moving that existing assignment before the queue branch caps both paths.
2. Queue failure forwarded a raw AxiosError while the initiator used `buildApiError`. The queue now invokes that same normalizer before rejecting a caller.

The remaining transport logic is unchanged. Tests use the real Axios instance, real interceptors and service serialization; only the HTTP adapter and the refresh HTTP boundary are controlled in memory. There is no live HTTP account, SQL or production API in these tests.

## Errors and validation

Normalized errors expose `message`, `status`, `problem` and `validationErrors`. Field messages are flattened/joined; otherwise detail/title/network message supplies the message. Network failure uses status zero. These paths, including queued refresh failure, are tested.

Client schemas are UX checks and are not identical to backend validators. Static comparison of `shared/validation/contracts.js`, `Offers/Validators/OfferValidators.cs` and DTOs found examples that remain outside this fix: offer payment terms have a backend maximum of 250 characters, notes have maxima, IDs are GUID-bound on the server, and validity must exceed server time by five minutes. The frontend schema checks a nonempty validity string and positive amounts but does not encode all these constraints. Preserve backend authority and map returned field errors; full per-endpoint parity belongs to P3-05/P4-03.

The actual direct-purchase service sends `/purchases/direct` with caller-owned `catalogProductId`, `quantity`, `deliveryAddress`, `notes` and `clientRequestId`; replay preserves serialized bytes. The modal generates a key for a deliberate submission and invalidates `['deals']` on success. The backend DTO allows address/notes/request ID to be optional, with server size/value validation. No payload or validator was changed here.

The actual avatar service uses multipart PUT `/auth/profile/avatar` with `fullName`, optional `phoneNumber`, `removeAvatar` and optional `avatar`. Its file/field serialization and returned data extraction are tested; server file signatures/limits remain separate backend coverage.

## Cache and identity ownership

| Caller/resource | Current source behavior |
| --- | --- |
| `App.jsx` | Session rehydration coordinates tokens/profile/auth store. On `auth:session-expired`, clears QueryClient, clears user and redirects when away from login. A real App effect test verifies private member data and current-user state are cleared. |
| Navbar logout | Calls logout when a refresh token exists, then clears QueryClient and auth state in `finally`; inspected in source, not an additional full browser logout test. |
| `authStore.clearAuth` / `tokenStore.clearAll` | Do not themselves own QueryClient clearing. Do not substitute them for the coordinated logout/expiry callers. |
| Marketplace | `['catalog', 'products', { categoryId, q: debouncedSearch }]`, 30-second stale time, previous-data placeholder; service receives category/search/page inputs. |
| Supplier products | `['catalog', 'categories']`, `['catalog', 'units']`, `['catalog', 'my-products']`; create/update/archive invalidate the catalog prefix. |
| Offer form | `['rfq', rfqId]` plus catalog units; success navigates to RFQ detail. No new invalidation or key factory was added. |
| Profile/avatar | Updates auth snapshot and `['company', 'members']` with an identity check before applying the result. |

Private keys are not uniformly company/user-scoped. Existing clearing boundaries therefore matter. The single expiry test is not proof against all identity-switch races. Current service functions generally do not forward React Query's AbortSignal; cancellation propagation remains an explicit P3-04 follow-up. No mass key rename, cache migration or new Zustand server cache was introduced.

## Verification and next scope

Two new suites add **22 tests**: `src/shared/api/axios.test.jsx` (18) and `src/App.contract.test.jsx` (4). The latter uses the real App/QueryClient/auth store, with a minimal login probe and layout replacing presentation only; jsdom scrolling is stubbed. Retry timing is set to zero while actual App retry policy remains in force. Default Vitest discovery already includes these JSX-named suites, so scripts/dependencies/configuration are unchanged.

Final `npm test`: **241 passed in 14 Vitest files**, plus **5/5 Node contract groups**. Focused transport ESLint and the production build passed. The prior 219 cases remain passing. No visual layout changed; no browser/SQL suite was repeated for these transport changes. Read-only backend DTO/validator inspection adds no new server security verification.

P2-03 is verified for this named characterization and two queue repairs. Broader transport/cache refactoring remains P3-04; UI/control work under P3-02 still has the documented theme/control differences and requires a selected caller/control. No deployment or database action follows from this result.

## 2026-11-28 — P3-04 notification query cancellation slice

The React Query signal now reaches Axios through the shared notification service for both navbar unread-count polling and the notifications-list filter. `notificationService.getAll(params, config)` retains its request parameters while carrying optional Axios config. Axios cancellation now passes through as `CanceledError` before generic API normalization or refresh handling. No cache key, retry policy, token behavior, response shape, or notification mutation changed.

Three added tests verify: the actual notification service passes the same AbortSignal into Axios and abort does not refresh or emit session expiry; the mounted Navbar query forwards its signal and clearing the client aborts/removes its private unread count; and the mounted notification page forwards its signal/filter parameters while clearing the client aborts its in-flight private list.

`npm test` passed **254 tests across 17 Vitest files**, plus **5/5 Node contract groups**. Focused ESLint passed for transport/service/page code. The final build and browser smoke are being rerun after this slice. Other service functions and query-key/invalidation patterns remain outside this named change.
