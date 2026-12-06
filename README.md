# DealZone — Egyptian B2B Industrial Raw-Material Marketplace

DealZone is an enterprise-grade digital procurement platform and marketplace tailored for Egyptian manufacturers, industrial raw-material suppliers, and mills. It bridges the gap between verified factories and certified suppliers through streamlined direct purchasing, structured price negotiations, competitive RFQ tenders, and transparent commercial deal tracking.

---

## Architecture & Technology Stack

```
+-----------------------------------------------------------------------------------+
|                                  DEALZONE PLATFORM                                |
+-----------------------------------------------------------------------------------+
|  FRONTEND (Vercel)                                                                |
|  - React 19, Vite 8, Tailwind CSS 4, custom UI components, Lucide Icons          |
|  - Zustand, TanStack Query v5, Axios with Token Auto-Refresh Interceptor          |
|  - Arabic (RTL) & English (LTR), custom dictionaries and Zustand                |
+-----------------------------------------------------------------------------------+
                                         |
                                         | RESTful JSON APIs (HTTPS)
                                         v
+-----------------------------------------------------------------------------------+
|  BACKEND WEB API (MonsterASP.NET / IIS)                                           |
|  - .NET 10.0, ASP.NET Core Web API, C# Clean Architecture                         |
|  - Domain-Driven Design (Domain -> Application -> Infrastructure -> Api)         |
|  - Entity Framework Core 10, MS SQL Server, Concurrency Tokens                    |
|  - JWT Bearer Authentication, Granular RBAC Permissions                          |
|  - Rate Limiting, Centralized ProblemDetails, Serilog Structured Logging           |
+-----------------------------------------------------------------------------------+
                                         |
                                         | ADO.NET / Port 1433
                                         v
+-----------------------------------------------------------------------------------+
|  DATABASE (Microsoft SQL Server)                                                  |
|  - 23 canonical EF Core migrations in source (2026-11-28 inventory)             |
|  - Restricted to 3 Major Industrial Sectors: Textiles, Food, Metals              |
+-----------------------------------------------------------------------------------+
```

---

## Core Business Capabilities

1. **Marketplace Direct Purchasing ("Buy Now"):**
   - Verified buyers purchase fixed-price materials and products directly with trusted server-side total calculations.
   - Automatically issues a commercial `Deal` in `AwaitingConfirmation`.
2. **Structured Product Negotiations ("Make an Offer"):**
   - Direct price proposal and counter-offer negotiation engine between buyers and suppliers.
   - Multi-round revision timeline with atomic deal generation upon terms acceptance.
3. **Consolidated Procurement RFQs:**
   - Unified procurement bidding engine with sealed-bid privacy, multi-item line quotes, downward-only revisions, and official contract awards.
4. **Supplier Product Management:**
   - Dedicated portal for suppliers to publish custom raw materials with either Fixed or Negotiable pricing.
5. **Egyptian Industrial Compliance:**
   - Strict 3-category taxonomy: **منسوجات (Textiles)**, **أغذية (Food)**, and **معادن (Metals)**.
   - Company verification workflow adhering to Egyptian commercial registry requirements.

---

## Repository Structure

```
DealZone/
├── backend/
│   ├── src/
│   │   ├── DealZone.Domain/          # Core entities, enums, domain rules
│   │   ├── DealZone.Application/     # DTOs, interfaces, FluentValidation validators
│   │   ├── DealZone.Infrastructure/  # EF Core DbContext, migrations, services, background jobs
│   │   └── DealZone.Api/             # Controllers, middleware, rate-limiting, web.config
│   └── tests/
│       ├── DealZone.UnitTests/       # Domain/Application xUnit tests
│       └── DealZone.IntegrationTests/# SQL Server tests with an explicit isolated-target guard
├── frontend/
│   ├── src/                          # React components, pages, hooks, state stores
│   ├── public/                       # Static branding assets & icons
│   ├── vercel.json                   # Vercel SPA routing rewrite rules
│   └── vite.config.js                # Vite build configuration
├── DEPLOYMENT_READINESS_REPORT.md     # Pre-flight deployment audit report
├── DEPLOYMENT_GUIDE.md                # Comprehensive deployment walkthrough
├── MONSTERASP_DEPLOYMENT.md           # MonsterASP.NET IIS configuration guide
├── VERCEL_DEPLOYMENT.md               # Vercel deployment instructions
└── DATABASE_DEPLOYMENT.md             # SQL Server SSMS migration execution guide
```

---

## Getting Started Locally

### Prerequisites
- [.NET 10 SDK](https://dotnet.microsoft.com); locally inspected SDK: **10.0.301**.
- [Node.js](https://nodejs.org); locally verified **22.16.0**, npm **10.9.2**. The current test dependencies require specific Node versions; the old “20+” prerequisite is insufficient.
- [Microsoft SQL Server](https://www.microsoft.com/sql-server) for database-backed application flows. Docker is not required by the current integration fixture.

See the [environment and execution baseline](docs/ENVIRONMENT_BASELINE.md) for lockfiles, configuration names, tooling gaps and test boundaries, and [frontend ownership rules](docs/FRONTEND_ARCHITECTURE.md) for current module responsibilities.

### 1. Backend Setup

Configure the intended nonproduction SQL and file-storage targets before starting the API. Development startup calls admin/catalog/demo seeders, and background jobs are enabled by default; `SeedDemoData=false` only disables demo seeding. Starting the API can write to its configured database. Configuration values and production state are not supplied by this README.

```bash
cd backend/src/DealZone.Api
dotnet run
```
API runs locally on `http://localhost:5023`.

### 2. Frontend Setup
```bash
cd frontend
npm ci
npm run dev
```
Frontend runs locally on `http://localhost:5173`.

### 3. Running Test Suites
```bash
# Unit Tests
dotnet test backend/tests/DealZone.UnitTests/DealZone.UnitTests.csproj

# Frontend Tests
npm --prefix frontend test
```

SQL integration tests run separately with an explicitly approved isolated SQL Server target and the three `DEALZONE_TEST_SQL_*` settings. They create/migrate/write generated test databases. Read the [test guard and environment requirements](docs/ENVIRONMENT_BASELINE.md) and [previous isolated SQL evidence](docs/RUNTIME_SQL_REPORT.md) before a database-backed run.

Latest recorded verification on **2026-11-27**: **234 unit tests**, **142 isolated SQL integration tests**, **219 frontend component tests** and **5 frontend contract groups** passed. Frontend build passed; lint reported **0 errors / 100 warnings**. Counts describe that tested worktree, not deployed coverage. See the [execution ledger](docs/REFACTORING_EXECUTION_LEDGER.md).

---

## Deployment Guides

Detailed, project-specific deployment documentation is available in the repository root:
- [DEPLOYMENT_GUIDE.md](DEPLOYMENT_GUIDE.md) — Master deployment walkthrough
- [MONSTERASP_DEPLOYMENT.md](MONSTERASP_DEPLOYMENT.md) — Windows / IIS hosting on MonsterASP.NET
- [VERCEL_DEPLOYMENT.md](VERCEL_DEPLOYMENT.md) — Vercel SPA frontend deployment
- [DATABASE_DEPLOYMENT.md](DATABASE_DEPLOYMENT.md) — SQL Server idempotent schema migration guide
- [DEPLOYMENT_READINESS_REPORT.md](DEPLOYMENT_READINESS_REPORT.md) — Historical deployment audit dated 2026-11-13

Use the [current repository deployment inventory](docs/ENVIRONMENT_BASELINE.md) alongside these historical guides. The SQL script named `DealZone_Full_Idempotent_Migrations.sql` contains 22 migrations and omits the Avatar migration; idempotency does not guarantee preservation of legacy data. No current production configuration, backup recovery or release readiness is established by the older reports.

---

## License
Proprietary — All rights reserved © 2026 DealZone.
