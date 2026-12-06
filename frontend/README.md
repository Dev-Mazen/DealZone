# DealZone frontend

React 19 / Vite 8 SPA using JavaScript/JSX, Tailwind CSS 4, React Router, TanStack Query, Axios, Zustand, React Hook Form and Zod. Components are maintained in this repository. Arabic/English behavior uses the custom translation hook and UI store; i18next dependencies are declared but are not used by the current application import graph.

## Local commands

Run from this directory with the repository lockfile. The locally verified toolchain is **Node 22.16.0 / npm 10.9.2**; the current Vitest/jsdom/ESLint dependencies have stricter engine requirements than a generic “Node 20+”.

```powershell
npm ci
npm run dev
```

Vite's default development URL is `http://localhost:5173`. `VITE_API_BASE_URL` controls the API endpoint at development/build time. A tracked `.env` currently defines that name; inspect its effective local value before connecting. Vite has no API proxy configured. Values intended for frontend bundles are public configuration, so do not place secrets in a `VITE_*` variable.

```powershell
npm test
npm run test:contracts
npm run test:components
npm run lint
npm run build
npm run preview
```

`npm test` runs the contract runner and then Vitest; the two subset commands are available independently. Build output is `dist/`; preview serves that output and does not start the backend. `vercel.json` supplies the SPA rewrite and immutable asset caching, without an API proxy.

Last verified on **2026-11-27**: **5/5 contract groups**, **219/219 component tests**, production build passed, lint **0 errors / 100 warnings**. The **2026-11-28** documentation inventory did not rerun those suites or change application code.

## Project references

- [Frontend ownership and module boundaries](../docs/FRONTEND_ARCHITECTURE.md): route/page/component/service/cache/store responsibilities and existing exceptions. New implementation remains JS/JSX; existing TS type/token scaffolding is outside the active application graph.
- [Test inventory](../docs/FRONTEND_TESTS.md): exact suites, exclusions, setup and separate browser-test boundaries.
- [Environment and execution baseline](../docs/ENVIRONMENT_BASELINE.md): actual versions, dependency locks, backend startup behavior and repository deployment surfaces.
- [Execution ledger](../docs/REFACTORING_EXECUTION_LEDGER.md): current task status and verification history.
- [Offer-layout comparison](../docs/performance/OFFER_LAYOUT_COMPARISON.md): measured mobile loading-shift repair.

React Compiler is not configured in `vite.config.js`. Keep existing theme/RTL/layout behavior and backend request contracts when changing a component; broader token, routing and API/cache consolidation retain their named plan scopes.
