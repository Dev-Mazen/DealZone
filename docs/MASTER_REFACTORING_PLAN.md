# DealZone Master Refactoring Plan

**Status** Blueprint complete; authorized execution is recorded in the [execution ledger](REFACTORING_EXECUTION_LEDGER.md). The latest P2-03 API/session/cache characterization and two queue fixes are verified on 2026-11-28. Historical baseline findings below are superseded by the current ledger and dated reports.

**Repository baseline** `main` at `39d5ac6` (local `origin/main`). Baseline checks on 2026-11-19 and final review on 2026-11-20.

[Execution ledger](REFACTORING_EXECUTION_LEDGER.md) · [Environment baseline](ENVIRONMENT_BASELINE.md) · [Frontend ownership](FRONTEND_ARCHITECTURE.md) · [Active theme/RTL inventory](UI_THEME_INVENTORY.md)

**Scope:** Evidence-led, behavior-preserving improvement of the existing application. This is not feature development or a license to deploy, change production data, rewrite the uncommitted avatar work, or implement a deferred product decision.

## Working agreement and completion rules

- Read this plan, the [execution ledger](REFACTORING_EXECUTION_LEDGER.md), applicable `AGENTS.md`, and current `git status` before each task. Identify the exact task ID and touched paths before editing.
- Work only on the approved task scope. Preserve unrelated work and existing user changes. The profile-avatar implementation and a large, unrelated `SupplierProductsPage.jsx` edit are present in the original worktree: neither is a clean refactoring baseline. Review and protect them separately before a future task touches either.
- All new or modified frontend implementation remains JavaScript/JSX; do not introduce TypeScript. The repository currently contains unused `.ts` token and type scaffolding that must not be mistaken for production JavaScript contracts or a mandate to migrate the application to TypeScript.
- Backend authorization, active membership, active-company and verification requirements enforce access. UI permissions only control presentation. Do not trust client-supplied ownership or tenant identifiers.
- Keep SQL Server, the four existing .NET projects, React/Vite, and the existing frontend/backend stacks. No replacement infrastructure or dependency is assumed.
- Do not access production data, change a runtime/production setting, publish/deploy, or run a migration without a separately authorized task. A proposed schema change requires an additive, reviewed, SQL Server-specific migration, a rollback/data-impact assessment and explicit approval before any production application.
- **SQL integration execution requires the current isolation guard.** P0-03 replaced the old fixed/drop fixture and verified isolated execution on 2026-11-27. Supply the three test-only settings and a fresh eligible isolated SQL Server target; see [environment/test boundaries](ENVIRONMENT_BASELINE.md) and [SQL evidence](RUNTIME_SQL_REPORT.md). Do not substitute the application connection or a retained review database for that setup.
- No performance defect is established by source inspection alone. Profile first; retain raw measurements, environment, workload and comparison. Do not add Redis, SSR, a queue, virtualization, an index, a CDN, or a hosting change on speculation.
- For every completed code task, record changed paths, command and exact outcome, focused regression evidence, and the next task in the ledger. **Completed** means the planned work and required tests ran successfully. **Verified** additionally requires reviewing the acceptance criteria and resulting diff. Mark blocked tasks with the evidence and unblock condition. A successful build is not proof of workflow or production readiness.
- Include accessibility, Arabic RTL/English LTR, API contract, ownership, verification and failure behavior in the relevant acceptance checks. Where a legal/commercial claim is uncertain, obtain the required product/legal direction; do not make legal conclusions.

## Original planning baseline (2026-11-19/20)

The branch is `main`, currently equal to `origin/main` at `39d5ac6`. The tracked modifications and new untracked files include the ongoing profile-avatar feature. `frontend/src/pages/catalog/SupplierProductsPage.jsx` has a separate 1,183-line, 752-insertion/431-deletion uncommitted interface/workflow rewrite. That rewrite is **not avatar integration**, is not explained by the avatar task, and has no independent review status in this plan. Preserve it untouched; ask the owner to establish its provenance and intended review scope before refactoring that page.

The frontend uses React 19, Vite 8, JavaScript/JSX, React Router, Zustand, Axios, TanStack Query 5, React Hook Form/Zod and Tailwind CSS 4. The current localization hook reads custom English and Arabic dictionaries backed by Zustand. The manifest declares i18next packages, while the inspected source contains no runtime imports of them. Treat references to Motion, Recharts and shadcn/ui as historical until their active use is established from the manifest and imports. The .NET 10 ASP.NET Core API uses Domain, Application, Infrastructure and API projects, EF Core with SQL Server, FluentValidation, JWT, policy handlers, Serilog and health checks. `frontend/src/App.jsx` lazy-loads route pages. `frontend/src/shared/api/axios.js` owns the Axios instance, token storage and refresh, and request error normalization. Service modules live in `frontend/src/shared/api/services/`. Production measurements, representative SQL plans and full integration verification are pending.

The frontend also contains unused `.ts` scaffolding under `frontend/src/styles/tokens/` and `frontend/src/types/`; the active application modules examined are `.js`/`.jsx`, and no application imports of those `.ts` files were found. Preserve the explicit JavaScript-only policy. Investigate any build or tooling implications before retiring/moving that scaffolding; do not adopt or expand TypeScript.

## Settled product and architectural decisions

These are execution constraints, not issues for an implementation agent to reinterpret.

- Company type is exclusively **Buyer or Supplier**. `Both` was discontinued; do not restore or propose it. Company capability and a member's operating role are different concepts.
- Backend policies and service ownership checks remain authoritative. Preserve active-member, active-company and verified-company enforcement.
- RFQ is the active competitive procurement workflow. Do not recreate a separate Tender workflow; retain legacy Tender data and historical relationships.
- Production catalog offers use genuine supplier-owned products. Derive/validate ownership on the server. Fixed-price products allow Buy Now and Make an Offer; negotiable products allow Make an Offer only. Suppliers cannot buy their own products. Keep competitor identities/private bid details private and buyer manual-award behavior unchanged.
- Negotiations are structured offers/counteroffers, not unrestricted chat. Keep accepted price/quantity and existing deal lifecycle and confirmation rules. No online payment, escrow or automatic shipping.
- Keep company contacts private, verification documents restricted, and shipping details available only to currently authorized administrative access.
- Legal Center implementation is paused. No new product features, workflow redesign or independent legal/copy edits in this refactor. Escrow/binding language issues belong in a separate, product/legal-reviewed task.
- Preserve the existing production stack absent a measured, concrete requirement. The developer works with SQL Server Management Studio; do not require DBeaver or Docker for deployment.
- Frontend source remains JavaScript/JSX; do not add TypeScript.

## Target architecture

### Frontend

Keep the existing application boundaries while improving consistency incrementally. `src/App.jsx` owns route assembly, lazy page loading and the shared `QueryClient`; `components/layout/` owns the public, authenticated and admin shells; `pages/` owns workflow orchestration and route-level state; `components/ui/` owns tested primitives; `components/composite/`, `components/catalog/`, and `components/negotiations/` own domain-focused shared building blocks; `shared/api/axios.js` is the HTTP, auth-refresh and error-normalization boundary; `shared/api/services/` contains endpoint-specific transport methods; `shared/validation/` owns existing schemas/contracts; `store/` contains cross-route client state; `hooks/` contains reusable UI policies and translation. Keep business-specific workflows in their feature modules; visual similarity alone is not grounds to merge them.

Use named query keys with stable inputs, narrowly invalidate dependent data, and reserve Zustand for client/auth/UI state rather than duplicating server query data. Keep React Query defaults deliberate and validate stale-time/retry changes against actual user flows. Page code should delegate transport to services and present loading, recoverable error, empty and success states. Validate client form usability without treating it as server validation. Keep locale direction, localized text, focus order and responsive behavior explicit. Make shared controls keyboard operable and screen-reader labeled, with visible focus, disabled/loading semantics, contrast, reduced-motion support where applicable, and no page overflow at supported mobile/desktop widths.

Use `frontend/src/styles/globals.css` as the runtime token source. It defines both `@theme` and `:root`, with overlapping values. Confirm computed styles before consolidating declarations. The reference scales below come from that file and the design guide. Preserve the computed baseline while adopting the tokens one component at a time.

| Area | Convention |
| --- | --- |
| Color and state | Use the existing navy `#06245B`, cyan `#00D9F5`, blue `#1266D6`, and success, warning, error and info tokens through named roles. Pair status color with a label or icon and verify contrast in context. |
| Typography and direction | Preserve Inter and Cairo stacks, fluid heading and body scales, and current weights. Set language and direction at document level. Use logical spacing and explicit direction for phone numbers, IDs and mixed text where needed. |
| Spacing and surfaces | Use the existing 4 px base spacing scale and named radii and shadows. Match elevation to the role of a surface. Cards, menus, dialogs and toasts retain their hierarchy. |
| Controls and feedback | Primitives such as Button, Input, Badge and Avatar own accessible states. Composites such as FileUpload and filters own repeated interactions. Feature modules own business validation and actions. Keep loading, empty, retry and success states distinct. |
| Responsive behavior | Use the existing 640/768/1024/1280/1536 px breakpoints. Validate at 320 and 390 px as well as tablet and desktop widths. Check focus restore, keyboard operation, overflow and reduced motion in Arabic and English. |

### Backend

Retain the Clean Architecture dependency direction: Domain owns business entities/invariants and depends on none of the upper layers; Application owns use-case DTOs/interfaces and depends on Domain; Infrastructure owns EF Core, SQL Server, service implementations, authorization context and background work and depends on Application/Domain; API owns HTTP/controller/middleware composition and calls Application/Infrastructure. Controllers stay thin; API responses use stable DTOs, not EF entities. Keep existing service and DbContext patterns where adequate; do not add a generic repository or mediation framework without evidence.

Consolidate equivalent validation and mapping only where contracts are demonstrably the same. Make tenant ownership, authorization, company capability, verification and active-member checks explicit and server-side for reads as well as writes. Preserve RFC 7807 ProblemDetails and compatible status codes/API contracts. Keep async I/O cancellation-aware. Keep transaction boundaries around multi-entity business operations and preserve filtered uniqueness/concurrency protections. Use `AsNoTracking` and server-side projection for read-only queries when appropriate; confirm generated SQL and behavior before altering query shape. Log operational outcomes without tokens, secrets, private document content or unnecessary personal data. Add characterization tests before changing multi-step procurement behavior.

### Database and delivery

SQL Server and the existing ordered EF Core migration chain are authoritative. For every proposed migration inspect the existing model, **all** intervening migrations and seed/data behavior, generated SQL, nullability, indexes and rollback impact. Preserve historical deal/RFQ/tender relationships and data; use expand/migrate/contract only where demonstrated necessary. Make no schema change just to satisfy architectural aesthetics. Measure production-like, non-sensitive query shape and representative SQL Server query plans before suggesting an index or optimization.

Keep IIS/MonsterASP backend and Vercel frontend as documented existing targets, not a mandate to redeploy. Inventory every actual environment and hosting constraint before touching deployment settings. Check secrets only by configuration *source/name/presence*, never print values. Treat CORS, JWT, SQL connection, private file access, upload and reverse-proxy limits as security boundaries. Track health-check behavior, startup/migration behavior, log visibility, database backups, restore evidence, compression/caching, TLS and hosting/native asset compatibility. Do not expose credentials in the ledger.

## Architecture decisions (ADRs)

Recorded 2026-11-20. “Accepted” records existing product or architecture direction. Task approval and unresolved deployment facts are tracked in the ledger.

### ADR-001 — Keep SQL Server and EF Core; make no unmeasured database optimization

**Status:** Accepted. **Context:** The application uses SQL Server, EF Core, ordered migrations, relational constraints and business data. No execution plans or production workload measurements were supplied. **Decision:** Preserve SQL Server/EF Core; inspect production-like read plans, query counts, indexes, cardinality, pagination/order stability and transaction behavior before an optimization. **Rejected:** switching database, speculative index additions, or assuming provider-neutral schema/query behavior. **Consequences:** DB changes require SQL Server migration/script review, before/after evidence, backward compatibility and an explicit operational approval.

### ADR-002 — Preserve four-layer Clean Architecture and backend-enforced permissions

**Status:** Accepted. **Context:** The repository contains four .NET projects, database-backed `ICurrentCompanyContext`, authorization requirements/handlers and service-level role/capability checks. **Decision:** retain layer boundaries and require server-side ownership/capability/verification checks; frontend gating remains usability only. **Rejected:** moving business authorization into React or introducing generic repository/mediator infrastructure as a default. **Consequences:** endpoint changes are accompanied by role/capability/IDOR regression checks and DTO/API compatibility review.

### ADR-003 — Keep production procurement as RFQ and structured product negotiation

**Status** Accepted product rule. Historical data retention is unverified. **Context** `20261114232341_RemoveTendersAndSyncModel.Up` drops the legacy Tender and Bid tables and their Deal links if present. No archive is established by that migration. **Decision** RFQ remains the competitive workflow. Protect any surviving legacy data and relationships. Preserve price-mode rules, manual award, server-derived ownership, competitor privacy, negotiated terms and deal confirmation. **Alternatives considered** Reintroducing Tenders or editing the historical migration in place, both excluded. **Consequences** P5-01 must trace the legacy data and P5-04 must block any rollout that would destroy it. A rollback that recreates tables cannot restore their rows. No claim is made about live databases or backups.

### ADR-004 — Company is one of Buyer or Supplier, not Both

**Status:** Accepted per latest task. **Context:** The repository now strictly validates Buyer or Supplier and the current user directive explicitly states Both was discontinued. Earlier report material/messages may describe the outdated Both requirement. **Decision:** the latest Buyer/Supplier-only directive controls implementation planning and the previous discrepancy is closed as superseded. Preserve distinct company capability and member operating role. **Rejected:** restoring Both or treating Both as backlog/debt. **Consequences:** do not schedule a Both migration or eligibility test; ensure existing Buyer/Supplier policy tests remain accurate.

### ADR-005 — Preserve JavaScript/JSX-only frontend authoring

**Status:** Accepted. **Context:** Active app and package are JavaScript/JSX; old `.ts` token/type scaffolding exists, including an otherwise misleading token README and showcase text. **Decision:** add no TypeScript. Assess actual imports/tooling when a task addresses the scaffolding; keep the runtime app contract in JavaScript and committed product policy. **Rejected:** expanding or gradually adopting TypeScript as part of refactoring. **Consequences:** any retirement of unused `.ts` scaffolding requires a separately scoped documentation/build-checking task; the mere presence of the files is not a runtime feature.

### ADR-006 — Preserve the implemented, uncommitted avatar feature

**Status:** Accepted; review still required. **Context:** the previous avatar task reports successful backend/frontend builds, four SQL integration tests and Arabic/mobile browser checks. Avatar code, SQL script, migration/snapshot, docs and tests are still uncommitted, and a large unrelated products-page rewrite is mixed into the same worktree. **Decision:** retain all modifications untouched; treat the avatar as prior completed feature implementation awaiting final source review/commit by the owner, **not** as a refactoring ticket or reason to rerun a database test. Its implementation uses optional `AvatarKey`, one SQL Server image row per user, sanitized/resized WebP, user-owned upload/removal and opaque-current-key delivery; preserve the existing JSON endpoint. **Rejected:** cleaning, resetting, formatting, cherry-picking or casually restaging this dirty tree. **Consequences:** a future avatar-specific review compares changed files to the original task and safe test evidence; verify production migration/deployment state separately with the operator before deploying. Production status is unverified here.

### ADR-007 — Make database isolation a prerequisite to integration tests

**Status:** Accepted. **Context:** the current shared `DealZoneWebApplicationFactory` drops/recreates the fixed local `DealZoneDb_IntegrationTests` database, while another migration test also creates/deletes a database on local SQL Server. **Decision:** do not run that broad suite until a disposable isolated database-server/database is explicitly established and destructive operations demonstrably cannot target application or production data. Per-test random database names help but do not make an unknown server safe. **Rejected:** suppressing exceptions or relying on a `_Tests` database suffix. **Consequences:** isolation becomes a blocking prerequisite for full integration and migration verification; the avatar's previous four tests do not certify unrelated integration safety.

### ADR-008 — Measure before performance and infrastructure work

**Status:** Accepted. **Context:** no representative Core Web Vitals, Lighthouse run, route bundle budgets, request traces, SQL plans, connection-pool observations or load profile were supplied. **Decision:** establish reproducible, privacy-safe baselines before prioritizing or accepting optimizations. **Rejected:** SSR, Redis, virtualization, queues, load balancing, CDN, indexes or cache changes justified only by convention. **Consequences:** record environment, test data sizes, routes, browser/device, network, payload/query shapes and comparable before/after figures; make no production latency claims without measurements.

### ADR-009 — Keep commercial and legal copy review outside refactoring

**Status:** Accepted; owner decision needed before separate review. **Context:** scans of public and dashboard UI found “escrow payment milestones”, “legally binding deal/contract”, and end-to-end/shipment-at-factory-door claims; inspected features do not substantiate an escrow processor or automatic shipping commitment. **Decision:** record these strings as potential representation drift; do not rewrite, ratify legal effect or resume the paused Legal Center. **Rejected:** automatically deleting or broadly rewording commercial language during UI/architecture cleanup. **Consequences:** a separately authorized owner/product/legal review identifies truthful approved language and exact locales before editing UI; keep it outside the phase backlog here.

### ADR-010 — Defer the large supplier-product UI edit pending ownership review

**Status** Accepted preservation rule. **Context** `frontend/src/pages/catalog/SupplierProductsPage.jsx` contains a separate UI rewrite with 752 insertions and 431 deletions. The diff adds product preview and editing interactions outside the avatar scope. **Decision** Preserve it as existing work and scope any review of the page separately. **Alternative considered** Grouping it with the avatar changes would mix independent behavior. **Consequences** Confirm its intended scope before editing the page. Review pricing, ownership, verification, create/edit/archive and save/error flows. Unrelated tasks can proceed.

## Execution order and detailed backlog

Status is from the current repository and prior chat evidence. Tasks marked **Blocked** need the listed precondition, not an assumed bypass. IDs and dependencies are stable; update the ledger before changing status.

### Phase 0 — Preparation and baseline

#### P0-01 — Worktree preservation and change ownership

- **Status:** Verified for this blueprint. Repeat the worktree check at the start of each implementation task.
- **Current evidence:** `git status --short --branch --untracked-files=all`, `git diff --stat`; `main == origin/main == 39d5ac6`; 26 modified tracked files and 14 new untracked paths. Avatar changes coexist with the 1,183-line supplier-products diff. No reset, clean, stage, commit or push.
- **Scope/target:** inventory before each turn; associate each delta with an authorized task; preserve and label unrelated existing work.
- **Likely paths:** `docs/REFACTORING_EXECUTION_LEDGER.md`, `docs/MASTER_REFACTORING_PLAN.md`.
- **Dependencies/risk:** prerequisite for every task; High (data loss if dirty tree is mishandled).
- **Preserve/accept:** all existing changes remain byte-for-byte intact; work only on named paths; a final status/diff identifies only intended additions/changes.
- **Checks/recovery:** `git status --short --branch --untracked-files=all`; `git diff --stat`; for docs `git diff -- docs` and `git diff --no-index /dev/null <new-file>` as relevant. Stop and investigate unexpected changes; restore only a demonstrably task-created error with owner approval.

#### P0-02 — Reproducible environment and baseline

- **Status:** Verified for repository environment/tooling/CI/deploy inventory on 2026-11-28. Actual hosting settings, release readiness and recovery rehearsal remain P6 scope and were not inspected.
- **Evidence:** [Environment baseline](ENVIRONMENT_BASELINE.md) records observed SDK/Node/npm/tool versions, lockfile/installed-package parity, script/launch/configuration names, missing pins, SQL script coverage and the dated 2026-11-27 test results. No application/configuration change or test rerun was needed for this documentation slice.
- **Target:** record SDK/runtime/dependency lock state, script entry points, CI/deploy surfaces, safe test categories and baseline results. Do not include secret values.
- **Likely paths:** `frontend/package.json`, `frontend/package-lock.json`, `frontend/vite.config.*`, `backend/DealZone.sln`, project files, `.gitignore`, workflow/deploy docs, environment variable **names only**.
- **Dependencies/risk:** P0-01; Low read-only, High if real credentials are printed or shared DB tests run.
- **Preserve/accept:** actual checkout evidence and exact versions/commands; credentials redacted; environment-specific checks labeled unrun.
- **Checks/recovery:** re-run `npm run build`, safe test scripts, `dotnet build` and unit tests when code changes; compare with this baseline. Never run migration-update/full integration commands as a discovery shortcut.

#### P0-03 — Test isolation and tier boundaries

- **Status:** Verified for isolated local execution on 2026-11-27 after owner authorized creation of dedicated SQL Server LocalDB instances. Four negative guard probes, a migration canary and all 142 integration tests passed; see the [SQL runtime report](RUNTIME_SQL_REPORT.md).
- **Evidence:** the old fixed-database/drop setup was replaced by the guarded generated-database implementation recorded in the ledger. Fresh inventories, restricted login permissions and server/catalog identity checks were verified live. Existing Dev was inspected read-only; new test instances were stopped with databases retained. A future process needs a fresh anchor-only instance.
- **Target:** written isolation proof and ownership boundary for each test tier; dedicated runbook/test target whose destruction cannot reach application/production data.
- **Likely paths:** `backend/tests/DealZone.IntegrationTests/Infrastructure/DealZoneWebApplicationFactory.cs`, migration and avatar integration tests, test project files and an **approved** test-only isolation setup.
- **Dependencies/risk:** prerequisite to P4-05, P5-04 and database-backed P7 tasks; Critical data risk.
- **Preserve/accept:** no test or migration connects to an application/production database; setup failure fails visibly rather than silently proceeding; positive and negative proof of isolation, cleanup, parallelism and failure behavior.
- **Checks/recovery:** initially static code review only. At a separately authorized step, operator verifies disposable server/identity/database, then run a harmless canary and verify target identity before destructive integration checks. If uncertain, keep task Blocked. The word `Tests` in a database name is not proof.

#### P0-04 — Performance baseline and evidence register

- **Status:** Frontend scope verified on 2026-11-27: three production builds passed and 72/72 synthetic browser samples captured. See the [baseline report](performance/P0-04_BASELINE.md) and execution ledger. API/SQL performance remains unmeasured; the later isolated SQL run established functional behavior only. The offer-layout slice was subsequently measured under P3-10/P7-05; see the ledger. No production-readiness claim is made.
- **Target:** reproducible frontend/page and SQL baselines with explicit environment, scope, sample sizes and privacy-safe artifacts before performance tasks.
- **Likely paths:** frontend build outputs and `src/App.jsx`; route workflows; selected `backend/src/DealZone.Infrastructure/Services/*.cs` queries; SQL scripts/query plans; ledger only until approved measurement captures exist.
- **Dependencies/risk:** P0-01/P0-02; Medium operational/security risk (no production secrets or customer records in artifacts).
- **Preserve/accept:** agree on routes, data distribution, browser/device/network, cache state and sample size. Capture route bytes, API p50/p95 and error rates, SQL statement counts/reads and plans. Measure several comparable runs. The generic field reference at p75 is LCP ≤2.5 s, INP ≤200 ms and CLS ≤0.1, split by device. Lighthouse supplies lab diagnostics and TBT as a proxy for INP. Agree on DealZone release budgets after measuring the baseline. [Core Web Vitals guidance](https://web.dev/articles/vitals)
- **Checks/recovery:** capture same-workload before/after under recorded conditions; discard and repeat non-comparable or sensitive captures. No optimization task can claim improvement without a comparison.

### Phase 1 — Existing audit baseline (complete; do not redo wholesale)

#### P1-01 — Full audit and audit closure

- **Status:** Completed in previous Codex conversation; revalidated only for material current conflicts.
- **Evidence:** prior chat’s “Phase 0 & Phase 1 — Project Discovery, Performance Baseline & Full Architecture Audit” and “Audit Closure Report” turns, and the latest explicit product decisions in the supplied blueprint. Outcomes carried forward: repo/stack and behavior audit; correct incomplete Sales Manager test-fixture diagnosis; dirty avatar preservation; broad SQL integration hazard; no measured production performance; language/copy review requires product/legal context.
- **Target/change:** no source changes; preserve the report and record specifically superseded conclusions below.
- **Paths/dependencies/risk:** source/evidence listed in the chat and ledger; P0 discovery; Medium rework risk.
- **Preserve/accept:** do not repeat generic audit; independently verify only changed or disputed facts. All access/ownership/security/performance claims link to inspected evidence.
- **Checks/recovery:** prior outputs as historical context; current focused checks in ledger. Return an unsupported claim to `Not Started` or `Blocked`, never silently carry it as verified.

The previous audit treated `Both` as a possible missing capability. ADR-004 closes that finding based on the latest product decision. The Sales Manager fixture omission remains open under P3-01.

### Phase 2 — Architecture, contracts and design system

#### P2-01 — Frontend contracts and minimal module boundaries

- **Status:** Verified for source inventory and documented ownership conventions on 2026-11-28. No modules moved/refactored; named exceptions and later slices remain open.
- **Current evidence/paths:** [Frontend architecture](FRONTEND_ARCHITECTURE.md) traces representative workflows and records routes/pages/UI/services/query/store/validation/locale owners. AST import inspection: 126 JS/JSX files, 96 referenced from `main.jsx`, 40 non-test page files, zero unresolved local imports and no active TS imports.
- **Target:** short documented JS/JSX ownership rules for route/pages/components/API services/server-cache/client-store/validation/locale; no moving whole pages as an end in itself.
- **Likely changes:** targeted JSX/JS modules only; a later explicitly approved canonical architecture-doc change. No TS introduction.
- **Preserve:** route URLs, API payloads, tenant gates, workflow states, per-feature behavior and page-specific copy.
- **Acceptance/tests:** representative modules follow boundaries; shared components prove common behavior/accessibility; feature-specific behavior remains explicit; focused browser/API tests pass.
- **Rollback:** small moves with imports, route and focused-test checks; revert only task-owned moves if acceptance fails.

#### P2-02 — UI token and RTL design-system source of truth

- **Status:** Verified for source inventory and narrow font-definition consolidation on 2026-11-28. Broader palette/control/spacing/shadow reconciliation remains a separate slice; no general redesign.
- **Current evidence/paths:** [Active theme/RTL inventory](UI_THEME_INVENTORY.md) records effective CSS precedence, TS scaffolding, brand/font/spacing/status/breakpoint callers and remaining discrepancies. Two compatibility font variables now reference the matching canonical theme properties. Production build, 219 component tests/five contract groups and 42 before/after browser comparisons (84 captures) passed; all 42 screenshot pairs are pixel-identical.
- **Target:** inventory actual active CSS/theme before defining stable JS/CSS tokens; map present brand/type/spacing/status/responsive patterns; remove duplicate definitions incrementally only when observed and justified.
- **Likely changes:** approved CSS and affected JS/JSX; never blanket edit pages. Retire or preserve TS scaffolding only after explicit import/build audit.
- **Preserve:** logo/brand, existing blue/navy/cyan and semantic states, English/Arabic text, Cairo/Inter presentation if confirmed, RTL/LTR flow, contrast, responsive layouts and reduced motion.
- **Acceptance/tests:** tokens resolve from the runtime bundle; screenshots at existing 320/390/768/1024/1280/1536 breakpoints and Arabic/English; keyboard/focus/contrast checks; no unintentional overflow or missing fonts.
- **Rollback:** page-by-page styles/tokens; retain before/after screenshots and revert token mapping if component behavior diverges.

#### P2-03 — API/query, validation, errors and auth contract

- **Status:** Verified for named transport/App characterization and two reproduced refresh-queue repairs on 2026-11-28. See [API/session/cache contract](API_CLIENT_CONTRACT.md). Broader cache/transport consolidation and uncovered identity/cancellation cases remain P3-04 scope.
- **Current evidence/paths:** `shared/api/axios.js`, `shared/api/services/*.js`, `shared/validation/{contracts,formSchemas}.js`, auth store, QueryClient in `App.jsx`, backend DTO/validator/controller contracts.
- **Target:** documented conventions for service-owned transport, stable query-key shape/invalidation, cancellation, refresh/retry behavior, error mapping, client-side UX validation and authoritative backend validators. No server-cache duplication in Zustand.
- **Likely changes:** one approved service/feature at a time and matching application/API DTO tests; do not mass-rename keys/routes.
- **Preserve:** refresh rotation/expiry semantics, authentication endpoints, API names/payloads, ProblemDetails mapping, validation text and accessible form errors.
- **Acceptance/tests:** contract fixtures match current response/request shapes; 401 refresh queue/error/failure flow; cache update/invalidation and stale failure states; malicious IDs still rejected by backend.
- **Rollback:** change one endpoint/page per task; restore exact key/contract if callers disagree.

#### P2-04 — Backend structure, service contracts and API standard

- **Status:** Source-architecture conventions Verified on 2026-11-28; endpoint-wide DTO/privacy acceptance remains with the named P4 contracts. Depends on P1-01; High behavior/security risk.
- **Current evidence/paths:** `backend/AGENTS.md`, `backend/src/DealZone.{Domain,Application,Infrastructure,Api}`, API controllers, app DI, RFC 7807 and authorization handlers.
- **Target:** project dependency map; thin controllers and DTO boundaries; validator/service/DI ownership; consistent policy names, error/status, cancellation and log-privacy conventions.
- **Likely changes:** only a named controller/service/interface/DTO per child task, plus focused unit/endpoint tests.
- **Preserve:** dependency direction, status and OpenAPI contracts, role/capability checks, CompanyType Buyer/Supplier, ownership, verification and tenant isolation.
- **Evidence/limits:** `BACKEND_SQL_OPERATIONS_CONTRACT.md` records the four-project dependency graph, representative purchases/controller/service/authorization and ProblemDetails conventions. Fresh solution build passed (0 warnings/errors), 234 unit tests passed, and seven model/audit tests passed without opening SQL. These checks do not certify every public DTO or role endpoint; endpoint-wide coverage remains P4 work.
- **Rollback:** contract-shape diff and narrow tests; roll back individual surface.

#### P2-05 — SQL/migration/query conventions

- **Status:** SQL/migration/query conventions Verified; live rehearsal and model-drift acceptance remain open (2026-11-28). Depends on P2-04. P0-03 gates database rehearsal and P0-04 gates performance claims. High data risk.
- **Current evidence/paths:** `DealZoneDbContext.cs`, `Persistence/Configurations/*.cs`, ordered EF migration chain and SQL Server deployment scripts.
- **Target:** established SQL Server-specific transaction/index/projection/pagination/concurrency and additive-migration review; retain EF migration history and audit data.
- **Likely changes:** only when a query or schema task has evidence and approved scope; create no speculative migration now.
- **Preserve:** SQL Server, unique accepted-offer/deal invariants, snapshot/foreign-key history, soft delete/audit and safe rollback expectations.
- **Evidence/limits:** Known filtered indexes, row versions, audit/soft-delete and migration-script coverage are documented in `BACKEND_SQL_OPERATIONS_CONTRACT.md`. Existing migration tests allow pending model changes; their fresh-database pass is not model/snapshot drift acceptance. No restore rehearsal, representative legacy-data verification, model-drift certification or query-plan baseline was performed for this task. Those gates remain required; no schema change was selected.
- **Rollback:** reviewed down SQL where safe, restore rehearsal and explicit plan for irreversible data transformations; do not imply `Down` recovers deleted production content.

#### P2-06 — Delivery, secrets, runtime and operations architecture

- **Status:** Repository delivery/operations conventions Verified; actual host, staging, backup and restore acceptance unverified (2026-11-28). Depends on P0-02/P0-04; High security/availability risk.
- **Current evidence/paths:** `MONSTERASP_DEPLOYMENT_GUIDE.md`, `MONSTERASP_DEPLOYMENT.md`, `VERCEL_DEPLOYMENT.md`, IIS `backend/src/DealZone.Api/web.config`, appsettings JSON, `Program.cs`.
- **Target:** documented environment inventory, approved release/rollback, health/security/log/backup/native asset/frontend cache controls; no change to chosen hosts absent operator approval.
- **Likely changes:** planning docs first; setting/deployment changes require their own explicitly approved task.
- **Preserve:** secret settings from environment/secret store, exact CORS, HTTPS, JWT verification, health/auth behavior, avatar WebP/native files and hosting upload request limits.
- **Evidence/limits:** Current Vercel/MonsterASP/IIS, worker, storage, health JSON and framework-dependent native-image requirements are recorded in `BACKEND_SQL_OPERATIONS_CONTRACT.md`. No live account/settings/TLS check, release artifact, staging smoke or backup/restore rehearsal was run. Keep them as release gates; no host or deployment setting changed.
- **Rollback:** tested previously published artifact and reversible setting recovery, migration compatibility and operator-owned backup.

### Phase 3 — Frontend refactoring (ordered by dependencies)

#### P3-01 — Test runner, pure RBAC fixture and unit-test structure

- **Status:** Completed on 2026-11-20; fixture correction and verification are recorded in the ledger. Broader component testing later completed under P7-01.
- **Historical evidence/paths:** `frontend/test-runner.js` has a verified Supplier Sales Manager fixture without `companyType`; `usePermissions.js` defaults omitted company type to Buyer; backend `OfferService.RequireSupplierMemberAsync` allows active verified Supplier Owner/Admin/SalesManager.
- **Target:** add `companyType: 'Supplier'` to the existing Sales Manager fixture. A read-only, in-memory trial of that one change passed all five test groups. Broader role coverage belongs to P7-01 and P7-02.
- **Likely changes:** `frontend/test-runner.js` only.
- **Preserve:** Buyer/Supplier exclusivity, backend authority, capability/company role distinction, unverified and inactive denial, SystemAdmin separation.
- **Acceptance/tests:** run `npm test` from `frontend/` and verify all five groups pass, including the existing Supplier Sales Manager assertions. Review the path-scoped diff for the single fixture edit.
- **Rollback:** test-only revert; do not change helper behavior to make an ambiguous fixture pass.

#### P3-02 — Shared primitives, forms and accessibility

- **Status:** Selected `Input`/login slice Verified on 2026-11-28; remaining shared controls and forms stay open. Depends on verified P2-02/P2-03/P3-01; Medium visual/interaction risk.
- **Current evidence/paths:** `components/ui/Input.jsx`, its existing tests, and `pages/auth/LoginPage.jsx`; broader form/control audit remains outside this slice. Browser evidence: `performance/p3-02-input-results.json`.
- **Target:** one demonstrably reusable control pattern for labels/errors/focus/loading/disabled semantics; preserve page layout and localized field validation.
- **Likely changes:** one primitive/composite plus caller(s); do not global-replace every form.
- **Preserve:** existing keyboard usage, API validation, focus management, RTL direction, error/success states and unique workflow-specific inputs.
- **Acceptance/tests:** Added stable generated IDs via `useId`, retained caller `aria-describedby` alongside the current hint/error, and made password reveal keyboard-accessible with a visible focus ring and disabled-state propagation. Four focused regressions, all frontend suites and the production-build browser path are passing. The real login route passed keyboard, visible-focus and reveal/hide checks in English and Arabic at 320/390/768/1440px. These checks do not certify all screen readers, all controls or every form.
- **Rollback:** revert isolated primitive and its consumers together.

#### P3-03 — Shell, routes, navigation and user/session state

- **Status:** Selected route-guard and mobile-navigation slice Verified on 2026-11-28; broader session/onboarding scope remains open. Depends on P3-02/P2-03; Medium/high access risk.
- **Current evidence/paths:** `App.jsx`, `components/layout/{AppLayout,Navbar,Sidebar,Footer,...}`, `constants/routes.js`, `store/authStore.js`, `hooks/usePermissions.js`, `App.navigation.test.jsx`, `performance/p3-03-navigation-results.json`.
- **Target:** consistent accessible navigation/session loading, explicit authenticated/company/admin route outcomes; no duplicated authorization state.
- **Likely changes:** specific shell/route modules and tests, not blanket page movement.
- **Preserve:** public/auth/company/admin routes, refresh/logout and dashboard behavior, per-role UI, full avatar identity updates and no cross-user cache leakage.
- **Acceptance/tests:** Six actual-App tests passed for guest/company/admin direct route outcomes and menu state. The production build passed synthetic guest/buyer/admin browser routes, bearer-token user rehydration, buyer denial/admin access, Arabic RTL public drawer keyboard close and mobile authenticated sidebar behavior. Browser evidence contains 12 local fixture calls, no external API or SQL. This does not replace backend authorization tests. Logout/refresh-failure/session-expiry and onboarding remain P3-03 work.
- **Rollback:** route/path and shell component changes are atomic and tested before proceed.

#### P3-04 — Shared API clients and cache contract

- **Status:** In Progress; notification-query cancellation slice passed focused tests; final build/browser recheck pending; depends on P3-01/P2-03; High auth/transport risk.
- **Current evidence/paths:** `shared/api/axios.js`, `shared/api/services/notificationService.js`, `components/layout/Navbar.jsx`, `pages/notifications/NotificationsPage.jsx`, `axios.test.jsx` and the two notification cache suites.
- **Target:** consistent service conventions, cache keys/invalidation, deliberate retries, stable error normalization and cancellation support where supported.
- **Likely changes:** per-service/page PR-sized modules and contract-focused tests.
- **Preserve:** auth token persistence/refresh, API base URL, language header, backend schemas/permissions and idempotent purchase behavior.
- **Acceptance/tests:** Existing P2-03 refresh/retry/error contract stays passing. Three new focused tests pass: Axios preserves abort errors without refresh/expiry, the actual Navbar unread-count query is aborted and cleared, and the actual notification page forwards its signal. Final production build/browser smoke remain to rerun. Wider service/key/invalidation patterns remain open; this is not full P3-04 acceptance.
- **Rollback:** revert specific service and key shape together.

#### P3-05 — Forms and company/auth workflow modules

- **Status:** Not Started; depends on P3-02/P3-04; High business/security risk.
- **Current evidence/paths:** `pages/auth/`, `pages/company/`, `pages/settings/`, Zod form schemas, auth/company services.
- **Target:** small workflow-level reuse for repeated labels, API field errors, loading, guardrails and success without collapsing separate business steps.
- **Likely changes:** one Register, Verification or Profile subflow and its test per ticket.
- **Preserve:** email verification, optional avatar compatibility, company type Buyer/Supplier only, verification/document privacy, role, onboarding/API behavior.
- **Acceptance/tests:** complete user-path smoke in both locales; validation from invalid/duplicate/network/save failure; no changes to server DTO/security.
- **Rollback:** revert the specific flow independently.

#### P3-06 — Catalog/marketplace and supplier product workflow

- **Status:** The owner authorized the four supplier-products lint fixes on 2026-11-27. That narrow slice is verified with edit/duplicate/create/discard and payload regressions. Broader catalog refactoring and acceptance of the pre-existing rewrite remain separate; dependencies and commercial invariants below still apply.
- **Current evidence/paths:** `pages/catalog/{CatalogPage,SupplierProductsPage}.jsx`, `pages/marketplace/MarketplacePage.jsx`, `components/catalog/`, catalog services, backend `CatalogService`, seeded master data.
- **Target:** preserve role-specific browse/manage flows; isolate reusable product form/card only after verifying semantic parity; an existing large products-page rewrite is not accepted or attributed to avatar work.
- **Likely changes:** page/service/domain slice only after rewrite provenance/review gate; current dirty file remains protected.
- **Preserve:** genuine server-validated supplier ownership; verified-company restriction; fixed-price Buy Now/Make Offer, negotiable Make Offer only, no self-purchase, inventory/concurrency and admin privacy.
- **Acceptance/tests:** Supplier/Buyer/Admin route and API matrix, edit/create/archive/duplicate/pagination and API errors, fixed/negotiable actions, Arabic RTL and mobile, and an independent review of the pre-existing page diff.
- **Rollback:** no touching shared dirty page until a clean approved source/base is agreed; maintain discrete feature diff.

#### P3-07 — RFQ, offers and manual award

- **Status:** Not Started; depends on P3-04/P3-05/P2-03; High competitive/privacy risk.
- **Current evidence/paths:** `pages/{RfqsPage,CreateRfqPage,RfqDetailPage}.jsx`, `pages/offers/`, RFQ/offer service/validators, backend RFQ/offer/domain services and authorization.
- **Target:** boundary-level reuse for forms/list and state views without hiding workflow-specific roles or competitor data.
- **Likely changes:** one RFQ or offer interaction per subtask.
- **Preserve:** RFQ active, manual award, confidential competing offers/identities, targeted ownership/capability checks and allowed status transitions.
- **Acceptance/tests:** Buyer/Supplier/Admin decision table; draft/publish/respond/revise/withdraw/award denial/stale request; endpoint and state-transition checks; no new Tender flow.
- **Rollback:** per-state-transition diff with captured API contract fixture.

#### P3-08 — Product negotiation and deal workflows

- **Status:** Not Started; depends on P3-07/P2-03/P2-04; Critical financial/contractual risk.
- **Current evidence/paths:** `pages/negotiations/`, `components/negotiations/`, `pages/deals/`, deal/negotiation services/DTOs and backend transaction/state services.
- **Target:** preserve the structured revision model; expose offer snapshot state clearly; no chat, online settlement, escrow or automatic dispatch.
- **Likely changes:** single state action/DTO display at a time with focused transition tests.
- **Preserve:** accepted price, quantity, shipping inclusion and all current deal confirmation/cancellation/dispute state and authorization.
- **Acceptance/tests:** version/replay/stale concurrency; participant/nonparticipant; each allowed/denied transition; immutable accepted price/quantity; browser confirmation/error/loading and Arabic/English.
- **Rollback:** explicitly tested transaction/state change per transition.

#### P3-09 — Notifications, company, shipping and admin surfaces

- **Status:** Not Started; depends on P3-03/P3-04 and P2-04; High privacy/ops risk.
- **Current evidence/paths:** `pages/notifications/`, `pages/settings/`, `pages/shipments/`, `pages/admin/`, corresponding API services/controllers.
- **Target:** shared shell/list/state rendering only where business/security semantics match; preserve per-user notifications and admin-only shipping detail boundaries.
- **Likely changes:** one component/API projection per subtask.
- **Preserve:** notification IDOR restrictions, no competitor/company private data leakage, admin policy and verification-document authorization, original identity semantics.
- **Acceptance/tests:** owner/nonowner/admin query matrix; unread/read/idempotency, document access, shipping-detail access; pagination/stable ordering; responsive Arabic layout.
- **Rollback:** route/surface-specific revert with access test.

#### P3-10 — Localization, visual accessibility and measured bundle efficiency

- **Status:** The measured offer-form layout slice is verified on 2026-11-27; see [comparison](performance/OFFER_LAYOUT_COMPARISON.md). Broader localization, accessibility and bundle work remains Not Started, with the dependencies below.
- **Current evidence/paths:** `hooks/useTranslation.js`, i18next dependencies, public/user/admin pages, 2,362 modules in current build, lazy route splits, actual CSS.
- **Target:** remove only proven duplicate translation/style behavior; accessible keyboard/motion/contrast/RTL; optimize only measured transfer or route costs.
- **Likely changes:** small locale/accessibility/performance slices, not copy/legal claims.
- **Preserve:** all approved language and commercial claims pending owner/legal review, route lazy loading and Arabic fonts/direction.
- **Acceptance/tests:** English/Arabic route matrix, keyboard/focus/contrast/RTL widths; route-chunk and measurement evidence against P0-04 before asset/code splitting changes.
- **Rollback:** per-route locale and style diff.

#### P3-11 — Direct purchase lint finding

- **Status** Verified on 2026-11-20 for the purchase request-ID lint repair and scoped retry/browser checks; see the ledger. The evidence below describes the original diagnostic.
- **Evidence and candidate path** `frontend/src/components/catalog/DirectPurchaseModal.jsx:123` reports `react-hooks/purity` on the `Date.now()` fallback inside submission logic. Establish whether the lint diagnosis reflects the execution path before choosing a correction.
- **Target and invariants** Resolve the diagnostic without changing the request payload, the conditions for purchase, or idempotency. Keep the four supplier-products lint errors attached to P3-06.
- **Verification** Run `npm exec -- eslint src/components/catalog/DirectPurchaseModal.jsx` in `frontend/`, then exercise submission and retry with the existing purchase behavior and a stubbed API. Run `npm test` and `npm run build` after an approved edit. Revert the isolated diff if request identity or retry behavior changes.

### Phase 4 — Backend refactoring

#### P4-01 — Domain invariants and characterization coverage

- **Status:** Not Started; depends on P0-01/P1-01/P2-04; High.
- **Current evidence/paths:** `DealZone.Domain/{Companies,Catalog,Purchasing,Rfqs,Deals,Identity}`, domain/unit tests.
- **Target:** identify untested invariants from code before extracting/refining them; guard them in pure unit tests.
- **Likely changes:** one entity/state invariant and unit test per task.
- **Preserve:** Buyer/Supplier exclusive type, role vs capability, negotiated/deal terms, RFQ/offer lifecycle and soft-delete/audit semantics.
- **Acceptance/tests:** narrow unit test and `dotnet test backend/tests/DealZone.UnitTests/DealZone.UnitTests.csproj --no-restore`; no HTTP/SQL dependency for pure invariants.
- **Rollback:** entity/test pair reverted together.

#### P4-02 — Service ownership and authorization boundaries

- **Status:** Not Started; depends on P0-03/P2-04/P4-01; Critical.
- **Current evidence/paths:** `Infrastructure/Authorization/`, `Services/CurrentCompanyContext.cs`, services and role-policy integration/unit tests.
- **Target:** explicit server-side owner/company/member/state checks, no client-supplied tenant trust, private projection discipline.
- **Likely changes:** one controller/action/service query and security test.
- **Preserve:** active user and membership, company active/verified requirements, Buyer/Supplier policy, SystemAdmin distinct from company admin, IDOR/document/competitor privacy.
- **Acceptance/tests:** positive/negative role/type/verification/active/owner test matrix and actual endpoint with isolated DB only after P0-03.
- **Rollback:** deny/fail closed; revert any ambiguous authorization change until business owner decides.

#### P4-03 — DTOs, validation and API consistency

- **Status:** Not Started; depends on P2-03/P2-04/P4-01; High API compatibility risk.
- **Current evidence/paths:** `Application/**/DTOs`, validators, `Api/Controllers/`, generated OpenAPI tests.
- **Target:** consistent request validation/error mapping and mapping ownership; align with observed responses, not docs alone.
- **Likely changes:** matched endpoint DTO+validator+service+contract test per ticket.
- **Preserve:** v1 route, JSON fields/enums/optional fields, existing JSON profile API, ProblemDetails and authorization semantics.
- **Acceptance/tests:** validator unit and API contract/OpenAPI smoke; compatibility snapshot; malformed and boundary input; no exposing domain entities.
- **Rollback:** version/compat additive DTO fix or revert; never silently break old clients.

#### P4-04 — Transactions, concurrency and state-transition safety

- **Status:** Not Started; depends on P0-03/P2-05/P4-01/P4-02; Critical data integrity.
- **Current evidence/paths:** transaction/concurrency service operations, EF mappings, filtered indexes in `Persistence/Configurations/`, tests.
- **Target:** clear transaction/uniqueness/idempotency/retry boundary for an evidenced race; preserve established constraints.
- **Likely changes:** exact service and SQL Server constraints/migration only if necessary; no abstract refactor.
- **Preserve:** accepted RFQ/unique deal, idempotent purchase request, offer revision snapshots, deal acceptance state; no duplicate awards or cross-company changes.
- **Acceptance/tests:** concurrent conflicting request, rollback/failure and repeat request through isolated SQL Server; generated SQL/index review and immutable successful snapshot.
- **Rollback:** reviewed additive constraints and existing-data preflight; remove new code only if preserved invariant still meets acceptance.

#### P4-05 — Queries, pagination and projections

- **Status:** Blocked pending P0-03/P0-04 evidence; Medium/high.
- **Current evidence/paths:** `Infrastructure/Services/*.cs`; `AdminService` and `CatalogService` contain read-only projections and `AsNoTracking`; query pattern varies.
- **Target:** optimize only identified slow/high-allocation or unbounded query; return stable, authorized paginated/projection results.
- **Likely changes:** one named query, DTO and service test; possibly index only in approved DB task.
- **Preserve:** visible order, counts, authorization/tenant filter, deleted rows, locale/status semantics, page API contract.
- **Acceptance/tests:** SQL Server plan, endpoint/query count, stable tie ordering, realistic data counts, response equivalence and latency/allocation comparison.
- **Rollback:** restore query/projection/index independently; no change on inconclusive measurements.

#### P4-06 — Errors, logs, cancellation and background work

- **Status:** Not Started; depends on P2-04 and relevant service tests; Medium/high operational/privacy risk.
- **Current evidence/paths:** API exception middleware, Serilog and request logging, date-time service, `Infrastructure/BackgroundJobs/`.
- **Target:** traceable actionable redacted errors, cancellation-aware APIs, resilient existing background tasks and no hidden failure.
- **Likely changes:** one error mapping/job behavior per task.
- **Preserve:** public ProblemDetails/status contract, email failure isolation where specified, scheduling/state and all secrets/private content.
- **Acceptance/tests:** controlled dependency failure/cancellation/log assertions without tokens/PII, health/readiness and retry idempotency.
- **Rollback:** restore per-handler behavior; maintain observable task failure and avoid swallowing new errors.

### Phase 5 — Database review and evidence-based optimization

#### P5-01 — Schema, constraints, migration and data-preservation inventory

- **Status:** Not Started. Static review depends on P2-05. Database verification requires P0-03 and an authorized target. High data risk.
- **Current evidence/paths:** migration chain, model snapshot, `Persistence/Configurations/`, database design, migrations and production baseline SQL.
- **Target:** migration-to-entity/schema mapping, ownership/history/soft-delete/filtered-index/backfill/reversibility inventory from code and approved schema metadata.
- **Likely changes:** inventory docs only or a separately approved migration.
- **Preserve:** all production records, identity/avatar ownership, historical Tender data, user/company/deal relationships, sequence/review/audit behavior.
- **Acceptance/tests:** compare migration IDs, snapshot, deployment scripts and seed expectations. Inspect migration `20261114232341` and any available archive or backup provenance. Identify which installation paths could destroy surviving Tender/Bid data and Deal links. Record the exact baseline for each SQL script. Rehearse forward application only in an authorized isolated SQL Server environment with representative legacy records. Record unknown live or backup state explicitly.
- **Rollback:** only data-safe `Down`/forward-fix; backup/restore rehearsal if destructive; no database writes in this task.

#### P5-02 — Query-plan and index review

- **Status:** Blocked until P0-04 and authorized safe database access; High.
- **Current evidence/paths:** EF query/service code and EF index configuration; no representative execution plan supplied.
- **Target:** index/plan review only for measurements tied to actual endpoints/data scale, write-cost/cardinality/filters and current indexes.
- **Likely changes:** index only if evidence justifies, in matched configuration, migration, SQL review and test.
- **Preserve:** write volume/transaction and filtered unique constraints; no broad index scripts to prod.
- **Acceptance/tests:** before/after actual SQL Server plan/logical reads/duration on equivalent safe data; measured write impact; correctness and migration validation.
- **Rollback:** explicit reviewed inverse DDL and deployment procedure; abort if test/prod schema diverge or rollback unsafe.

#### P5-03 — Pagination, query tracking and contention review

- **Status:** Not Started; depends on P0-04/P5-01; High for contract/data correctness.
- **Target:** tune a measured hot query with stable pagination, minimal projection, appropriate tracking and understood isolation/contention.
- **Likely paths:** selected service query plus DTO/service/query integration test; migrations only with P5-02 evidence.
- **Acceptance/tests:** realistic heavy/tied/empty page data, authorization filters, stable order across pages, plan/round trips and matching response semantics.
- **Rollback:** one query path at a time; restore prior semantics if equivalence unproved.

#### P5-04 — Migration release, restore and deployment compatibility

- **Status:** Blocked pending P0-03, P5-01, P6-01 and explicit operator approval; Critical.
- **Target:** safe deployment/rehearsal/rollback procedures for an explicitly identified version and environment.
- **Likely paths:** migration, generated idempotent script/deploy docs only after separate scope approval; never alter live database during planning.
- **Preserve:** backup verification, exact applied migration state, old/new API compatibility, avatars/production records and IIS publish artifacts.
- **Acceptance/tests:** reviewed script, scratch forward/rollback or recovery rehearsal, production preflight and owner-authorized execution only; audit result and record state after.
- **Rollback:** forward corrective migration or tested restore; never casually `Down` irreversible production data.

### Phase 6 — Infrastructure and delivery review

#### P6-01 — Configuration, secrets and host inventory

- **Status:** Not Started. Depends on P0-02. High security risk. Static inventory can proceed independently of performance measurement.
- **Target:** verified local/dev/staging/prod configuration-source/requirement matrix and accountable operator, no values exposed.
- **Likely paths:** appsettings examples, Vercel/IIS config, deploy docs and CI; read-only inventory first.
- **Preserve:** secret separation, HTTPS, allowed-origin and strong production JWT requirements, current API/frontend base and avatar image/native assets.
- **Acceptance/tests:** key names/sources/presence only; sanitized deployed config, startup validation, CORS/auth/health smoke; no leaked credentials.
- **Rollback:** config deployment has named previous value/source and owner/operator procedure; do not directly rotate production secrets.

#### P6-02 — Build artifact, caching, health and logging review

- **Status:** Not Started; depends on P0-04/P6-01; Medium.
- **Target:** verify actual browser route chunk/cache behavior, ASP.NET health and IIS logs/limits before any change.
- **Likely paths:** `frontend/vite.config.*`, `frontend/vercel.json`, `backend/src/DealZone.Api/Program.cs`, `web.config`, deployment guides.
- **Acceptance/tests:** representative route/API response and health probes, cache/cors/security header check, payload/transfer/browser trace comparison, native avatar image load; no secret or private-content leakage.
- **Rollback:** original artifact/header/config and host-specific fallback validated.

#### P6-03 — Backup/restore and release/rollback rehearsal

- **Status:** Blocked pending operator-owned staging and P6-01/P5-04; Critical.
- **Target:** evidence of database restoration and application rollback against a disposable nonproduction environment, then release checklist tied to the hosted setup.
- **Likely changes:** docs/procedures and an authorized staging change only.
- **Acceptance/tests:** restore to isolated destination, data consistency, app health, auth, core purchase workflow, old/new schema compatibility, audit trail and correct cleanup.
- **Rollback:** stop release on failed restore, migration drift, health or recovery; communicate actual operator action needed.

### Phase 7 — Testing and measured final verification

#### P7-01 — Frontend regression/unit/component test foundation

- **Status:** Verified on 2026-11-27 after explicit owner authorization. The ten existing JSX suites are runnable, and two focused page suites cover the approved fixes.
- **Current evidence/paths:** `frontend/package.json` runs both the original contract runner and Vitest. Clean lockfile install, 5/5 contract groups and 219/219 component tests passed. See [test inventory and exclusions](FRONTEND_TESTS.md).
- **Target:** maintain a reliable low-cost pure function/contract suite; add component tests/framework dependencies only if required by an approved scope and actual test inventory.
- **Likely paths:** runner/package scripts only if explicitly approved, test files, components under test.
- **Preserve:** JS/JSX-only policy, lockfile integrity, app behavior.
- **Acceptance/tests:** deterministic scripts run from clean install; precise failures and no silent skipped suite; unit/accessibility interaction coverage tied to behavior.
- **Rollback:** isolate test-runner changes; do not update dependencies incidentally.

#### P7-02 — Isolated backend endpoint and API-contract tests

- **Status:** Blocked until P0-03; depends on P2-03/P4-02/P4-03; High.
- **Target:** safe endpoint/DTO/ProblemDetails/authorization/privacy test matrix.
- **Likely paths:** `backend/tests/DealZone.IntegrationTests/**`, test factory and API DTO source.
- **Preserve:** no shared or production DB; no credentials; current business flow state.
- **Acceptance/tests:** isolation proven, then verify happy/failure/unauthorized/forbidden/IDOR/validation/OpenAPI contracts for each approved slice.
- **Rollback:** interrupt the run if the actual connection/server/database differs; close/delete only the task-owned uniquely created disposable target.

#### P7-03 — End-to-end marketplace and role workflow coverage

- **Status:** Blocked until P0-03 and safe nonproduction browser/API environment; depends on P3-05 through P3-09/P7-01/P7-02; High/critical.
- **Target:** user-observable Buyer/Supplier and admin journeys with controlled test identities and cleanup.
- **Likely paths:** existing browser test tooling/approved E2E tests, routes/services and fixture data only when approved.
- **Preserve:** roles, verification, owner-bound inventory, competitor privacy, negotiated price/quantity, award and deal lifecycle.
- **Acceptance/tests:** registration/verification, catalog/offer/RFQ/manual award/deal progression and denial/failure paths; RTL/mobile; tests report actual result.
- **Rollback:** use only disposable data/API accounts; safely clean only owned test records; no production browser writes.

#### P7-04 — Security/privacy and concurrency review

- **Status:** Not Started; depends on P0-03/P4-02/P4-04/P7-02; Critical.
- **Target:** threat-informed IDOR/tenant/auth/upload/document/private company data and race-condition coverage based on actual endpoints/data.
- **Likely changes:** tests first; vulnerability fix only after a verified finding and separately scoped task.
- **Preserve:** all existing authorization; no display of sensitive test data in logs/artifacts.
- **Acceptance/tests:** deny matrix for wrong user/company and invalid/inactive/unverified states; simultaneous accept/purchase/revision checks; avatar invalid content, key revocation and failure rollback remain separately covered.
- **Rollback:** revert newly introduced test fixtures only if they leak data; fail closed on any verified access violation and record owner escalation.

#### P7-05 — Frontend/backend/database performance comparison

- **Status:** Scoped frontend offer-layout comparison verified on 2026-11-27. Backend/SQL and remaining frontend comparisons are pending their own workload and optimization scope; no live performance conclusion is implied.
- **Target:** repeat identical measured routes/queries/workloads and report before/after significance, variance, bottleneck and trade-offs.
- **Likely paths:** no source unless separately tasked; ledger records results.
- **Preserve:** functional/API equivalence, correctness, availability, privacy and release SLA; no artificial claim of target without baseline/owner SLO.
- **Acceptance/tests:** recorded Lighthouse/Core Web Vitals or appropriate field-safe alternative, route bundle, request/SQL/query and load metrics with environment and sample range; signed off target from actual owner, not invented here.
- **Rollback:** revert only measured harmful optimization; retain original run and runnable workload.

#### P7-06 — Final regression and release-readiness gate

- **Status:** Not Started; depends on all selected tasks and P5-04/P6-03/P7-01–05; Critical.
- **Target:** approve only the explicitly scoped release with documented business-rule, privacy, API, migration, backup, health, test, performance, accessibility and operator evidence.
- **Likely paths:** no default app edits; approval/release evidence recorded in ledger or separately approved release docs.
- **Preserve:** no auto-deploy, production migration or push without the corresponding approval.
- **Acceptance/tests:** cleanly understood diff, successful exact intended suites, no unreviewed changed files, owner-reviewed open risks and rollback; release-specific signoff.
- **Rollback:** block release/return to task owner if any destructive, breaking, privacy or migration risk remains unresolved.

## Prioritized execution sequence

Task-level dependencies above govern each slice. The sequence below shows where work can start independently.

| Order | Task IDs and gate |
| --- | --- |
| 1. Baseline repair | Start with P3-01 after approval. P3-11 is a separate lint investigation. P0-01 and P1-01 already provide the inventory and audit. |
| 2. Unblock proof | Progress P0-03 database isolation and P0-04 measurement design independently. P7-01 can start after P3-01. Begin P6-01 environment inventory from P0-02. |
| 3. Conventions | P2-01 informs P2-02 and P2-03. P2-04 precedes P2-05. P2-06 covers delivery and operations. Static design and inventory can proceed before any database rehearsal. |
| 4. App slices | P3-02 and P3-04 form the frontend base. P3-03 follows P3-02. Then P3-05, P3-06/P3-07, P3-08 and P3-09 as dependencies allow. Treat P3-10 as scoped accessibility and measured performance work. Backend starts with P4-01, then P4-02/P4-03, P4-04 and measured P4-05. P4-06 can proceed separately. Keep authorization and API tests alongside each slice. |
| 5. Data and delivery | P5-01 traces schema history and backup provenance. P5-02/P5-03 require evidence. P5-04 reviews migration compatibility and requires explicit approval for execution. P6-02 and P6-03 cover artifact/health checks and restore rehearsal. |
| 6. Final evidence | P7-02/P7-04 cover contracts, authorization and concurrency after isolation. P7-03 covers complete workflows. P7-05 compares measured results. P7-06 reviews only the proposed release and its applicable gates, including operational approval where required. |

## Regression and risk register

| Risk and evidence | Control and affected work |
| --- | --- |
| Fixed SQL fixture drops and recreates a database even during host setup. | P0-03 must prove an isolated destination and fail closed on ambiguous configuration. Gate DB-backed P4/P5/P7 checks. |
| The historical Tender removal can discard pre-existing records and Deal links. Live history and archive availability are unknown. | P5-01 traces migration and backup provenance. P5-04 requires a preservation or recovery route before any affected rollout. Keep RFQ as the active flow. |
| The uncommitted avatar changes and supplier-products rewrite span different features. The narrow supplier lint slice is now verified. | Preserve both feature diffs. Broader supplier rewrite review and avatar production rollout retain independent scopes. |
| Refactoring policy checks or projections can expose tenant data or disable valid access. | P4-02/P7-02 test roles, company type, active status, verification, resource ownership and redaction. Verify public contact, competing-offer, verification document and shipping boundaries. |
| Pricing, revisions, retries and award/confirmation can change terms or duplicate deals. | P3-07/P3-08/P4-04/P7-04 verify frozen terms, manual award, successful retry and rollback against current constraints. |
| Original contract/component-runner and five lint errors are resolved; 100 warnings remain. | Keep contracts plus Vitest in the default test command. P3-01/P3-11 and P7-01 evidence is in the ledger; review remaining warnings only with a named task. |
| Marketing copy refers to escrow, binding contracts or shipping capabilities. | Keep a separate copy item C-01 with product/legal review. |
| Latency and performance claims lack representative data. | P0-04 and P7-05 record comparable measurements and owner-approved budgets. |

## Verification and candidate file map

Paths in this table are concrete starting points for an approved task. Start with the smallest named slice and narrow the final edit list before implementation.

| Tasks | Candidate files or current evidence | Verification entry point |
| --- | --- | --- |
| P0-01/P0-02/P1-01 | The two planning docs, `frontend/package.json`, `frontend/package-lock.json`, `frontend/vite.config.js`, `backend/DealZone.sln`, `backend/AGENTS.md` | Review `git status --short --branch`, `git diff --stat`, safe build/test commands in the ledger and the prior audit. |
| P0-03/P7-02/P7-04 | `backend/tests/DealZone.IntegrationTests/Infrastructure/DealZoneWebApplicationFactory.cs`, `Persistence/EmptyDatabaseMigrationTests.cs` and `Endpoints/{ProfileAvatar,AuthorizationPolicies,DirectPurchase,TargetedRfq}IntegrationTests.cs` under the integration project | Inspect connections and cleanup first. After isolation approval, use `dotnet test backend/tests/DealZone.IntegrationTests --no-restore --filter 'FullyQualifiedName~AuthorizationPoliciesIntegrationTests'` for the role slice. Select the equivalent named filter for each additional slice. |
| P2-01/P2-02/P3-02/P3-03/P3-10 | `frontend/src/styles/globals.css`, `frontend/src/App.jsx`, `frontend/src/components/ui/{Button,Input,Modal}.jsx`, `frontend/src/components/layout/AppLayout.jsx`, `frontend/src/hooks/useTranslation.js` | Run the frontend build and test runner. For visual changes, verify Arabic/English, mobile/desktop, keyboard navigation and focus in the affected routes. |
| P2-03/P3-04/P3-05 | `frontend/src/shared/api/axios.js`, `frontend/src/shared/api/services/authService.js`, `frontend/src/shared/validation/contracts.js`, `frontend/src/pages/company/VerificationPage.jsx` | Run the frontend runner and a stubbed affected workflow. Check private cache invalidation and session failure behavior for auth changes. |
| P3-06/P3-07/P3-08/P3-09/P7-03 | `frontend/src/pages/marketplace/MarketplacePage.jsx`, `frontend/src/pages/catalog/SupplierProductsPage.jsx`, `frontend/src/pages/RfqDetailPage.jsx`, `frontend/src/pages/negotiations/NegotiationDetailPage.jsx`, `frontend/src/pages/deals/DealDetailPage.jsx`, `frontend/src/pages/notifications/NotificationsPage.jsx`, `frontend/src/pages/shipments/ShipmentDetailPage.jsx`, `frontend/src/pages/admin/AdminVerificationDetailPage.jsx` | Run build/tests and one approved buyer, supplier or admin journey per slice. Check denied actions, errors and state transitions. Browser tests backed by SQL require the verified test target. |
| P2-04/P4-01/P4-02/P4-03/P4-04 | `backend/src/DealZone.Domain/Companies/Company.cs`, `backend/src/DealZone.Infrastructure/Services/{CurrentCompanyContext,OfferService,NegotiationService,DealService}.cs`, `backend/src/DealZone.Api/Controllers/AuthController.cs`, `backend/tests/DealZone.UnitTests/Companies/CommercialWorkflowRoleSeparationTests.cs` | Run `dotnet test backend/tests/DealZone.UnitTests --no-restore --filter 'FullyQualifiedName~CommercialWorkflowRoleSeparationTests'` for the role slice. Check the matching endpoint/DTO contract after P0-03. |
| P4-06/P6-02 | `backend/src/DealZone.Api/Infrastructure/{GlobalExceptionHandler,DatabaseHealthCheck}.cs`, `backend/src/DealZone.Api/Program.cs`, `backend/src/DealZone.Infrastructure/BackgroundJobs/{TokenCleanupBackgroundService,OfferExpiryBackgroundService}.cs`, `frontend/vercel.json` | Run the backend build. Use the isolated endpoint tests for failure/health behavior and inspect headers and compressed transfers in approved staging. |
| P0-04/P4-05/P5-02/P5-03/P7-05 | `frontend/vite.config.js`, `backend/src/DealZone.Infrastructure/Services/CatalogService.cs` and `backend/src/DealZone.Infrastructure/Persistence/Configurations/CatalogConfigurations.cs` are initial catalog candidates. | Capture Vite output, browser trace or Lighthouse lab run, and actual SQL plans and IO/time in SSMS on the approved environment. Compare same inputs, filters, page ordering, anonymized data scale and cache conditions. |
| P2-05/P2-06/P5-01/P5-04/P6-01/P6-03/P7-06 | `backend/src/DealZone.Infrastructure/Persistence/Migrations/DealZoneDbContextModelSnapshot.cs`, `Persistence/Scripts/DealZone_Full_Idempotent_Migrations.sql` under Infrastructure, `backend/deploy/add-profile-avatar.sql`, `backend/src/DealZone.Api/web.config`, `MONSTERASP_DEPLOYMENT_GUIDE.md`, `VERCEL_DEPLOYMENT.md` | Verify script start/end migration IDs and rehearse apply and recovery only on the authorized disposable target. Verify compatibility, artifact contents, backup restore, health and operator signoff before an affected release. |
| P7-01 | `frontend/test-runner.js`, `frontend/package.json`, `frontend/src/components/ui/{Button,Modal}.test.jsx` | Run `npm test` and establish an explicit component-test command if approved. Record which suites ran and list exclusions. |

### C-01 — Commercial copy review

**Status** Blocked pending separate product/legal scope and approved language. Medium representation risk. The escrow claim is in `frontend/src/pages/deals/DealsListPage.jsx:207`. Candidate wording sources also include `frontend/src/pages/public/{LandingPage,AboutPage}.jsx` and `frontend/src/pages/negotiations/NegotiationDetailPage.jsx`. Compare each claim in Arabic and English with the current deal confirmation and shipment flows. Remove or correct unsupported claims only after wording approval. Preserve workflow and status logic and keep the Legal Center paused. Verify the exact strings in both locale views after an approved copy edit. Revert the copy-only diff if the approved language is misstated.

## Known discrepancies and non-backlog exceptions

1. `backend/AGENTS.md` describes the repository as backend-only and says backend phases are complete. The actual full-stack work and open plan contradict that historical scope statement. Retain its backend architecture rules; use the explicit current task and [frontend ownership document](FRONTEND_ARCHITECTURE.md) for frontend work. No agent instructions were changed.
2. The old fixed/drop test fixture was replaced under P0-03. Root/frontend README and current environment instructions were reconciled on 2026-11-28; SQL suites require the isolated-target guard. Historical audit/rollout reports remain dated evidence.
3. Legacy frontend `.ts` token/type files and their guides conflict with the explicit JS/JSX-only current policy and were not found imported by app `.js/.jsx`; verify project tooling before retiring any.
4. Historical lint counts are superseded: the latest verified frontend result is zero errors and 100 warnings. The supplier-products lint slice is verified; the larger pre-existing rewrite retains its separate review scope.
5. Existing public/dashboard English copy mentions escrow payment milestones and binding/automatic shipment claims. This is a separate wording-verification issue, not an approved code or legal conclusion.
6. Avatar implementation/test/deployment history comes from the previous feature chat and `docs/profile-avatar.md`; the repository has no committed avatar change and no independent database inspection. Treat code/build/test evidence separately from production deployment status.
7. The Tender removal migration contains destructive steps for legacy tables and Deal links that conflict with preservation if those records still exist on a migration target. P5-01 covers evidence and P5-04 covers rollout.

## Current execution pointer

P3-01 and subsequent authorized work are recorded in the [execution ledger](REFACTORING_EXECUTION_LEDGER.md). P2-02 theme/RTL inventory and P2-03 transport/App characterization are Verified. P2-04 source conventions, P2-05 SQL conventions (with model-drift/restore acceptance open), and P2-06 repository delivery conventions (with live release acceptance open) are recorded in `BACKEND_SQL_OPERATIONS_CONTRACT.md`. The selected P3-02 Input/login slice is Verified; continue with P3-03 while preserving the open broader form and operational scopes. Use the current ledger and dated evidence; do not infer that partial source conventions satisfy operational acceptance.

## Task-change protocol

Before implementation: owner selects task ID and scope; update its status to `In Progress` in the ledger; capture clean understood baseline while preserving dirty work; inspect target code and dependencies; add characterization test if business behavior changes. After implementation: run narrow suite, check build/lint where applicable, review path-scoped diff and ensure no unapproved files, verify original security/business matrix, then ledger exact output and status. Any unclear company capability, API compatibility, legal claim, irreversible migration or database target pauses the task for owner decision. Keep “Completed” separate from “Verified” and record the exact next task/action.
