# DealZone

**Trade Smarter. Grow Faster.**

DealZone is a B2B digital platform that connects buyers of raw materials with suppliers in Egypt. It organizes the whole sourcing journey: search, request for quotation (RFQ), quote comparison, selection, and follow-up until delivery and rating.

- Three sectors are built into the platform: textiles, metals and food-industry inputs. **Only textiles is open to users now.** A sector opens from the admin panel, with no new code.
- Geography: all of Egypt from day one. There is no governorate restriction.
- DealZone is **not** a shop, a seller, a warehouse or a shipping company, and it **never holds the money of a deal**. Buyers pay suppliers directly (InstaPay, bank transfer, cheque, or cash with a signed receipt) and upload the receipt; the platform only records what happens.
- The platform earns a commission from suppliers on completed deals. It is behind a feature flag and is OFF for now. The buyer is always free.

## How it works

1. The buyer posts an RFQ with a sector and the specs for that sector (textiles: fabric type, material, GSM, width, colour, quantity). RFQs from sectors that are not open yet are stored as a demand test.
2. The RFQ is routed to matching verified suppliers, who send quotes (price, delivery cost or pickup, delivery date, deposit %, offer validity).
3. The buyer compares quotes: price, minimum order, delivery, verification badge, rating, area and completed deals.
4. The buyer selects a quote. A numbered purchase order (DZ-0001, DZ-0002, …) is issued as a PDF, and both parties click "Confirm".
5. After confirmation, contact and payment details unlock. Then: deposit receipt, delivery tracking, balance receipt, and ratings from both sides.

Marketplace products, direct orders and structured negotiation (counter-offers, no chat) work behind feature flags and follow the same order flow. There is no buyer-supplier chat.

**Supplier verification** has two levels: Level 1 is documents (commercial register + tax card); Level 2 is a field visit recorded by the admin with a 6-point checklist.

The whole site is bilingual: Arabic (RTL) and English (LTR).

## Stack

| Layer | Technology |
|---|---|
| Frontend | React + Vite, Tailwind CSS, TanStack Query, Zustand |
| Backend | .NET, ASP.NET Core Web API, Clean Architecture (Domain → Application → Infrastructure → Api), EF Core |
| Database | SQL Server (schema changes through EF Core migrations only) |

## Repository structure

```
DealZone/
├── backend/
│   ├── src/        # DealZone.Domain / Application / Infrastructure / Api
│   └── tests/      # UnitTests and IntegrationTests (SQL Server)
├── frontend/       # React app (src/, public/, vite config)
├── docs/           # Audit, decisions, security notes, environment baseline
│   └── archive/    # Old documents and SQL scripts: NOT references
└── CLAUDE.md       # Product rules and working agreement
```

## Run locally

Prerequisites: .NET SDK, Node.js with npm, and a **non-production** SQL Server. See [docs/ENVIRONMENT_BASELINE.md](docs/ENVIRONMENT_BASELINE.md) for versions and configuration names.

Backend (point it at a development database first; development startup runs seeders and background jobs, so it can write to the configured database):

```bash
cd backend/src/DealZone.Api
dotnet run
```

The API listens on `http://localhost:5023`.

Frontend (copy `frontend/.env.example` to `frontend/.env` first; the `.env` file is not committed):

```bash
cd frontend
npm ci
npm run dev
```

The web app runs on `http://localhost:5173`.

Tests:

```bash
dotnet test backend/tests/DealZone.UnitTests/DealZone.UnitTests.csproj
npm --prefix frontend test
```

SQL integration tests need an explicitly approved isolated SQL Server target; read the guard notes in [docs/ENVIRONMENT_BASELINE.md](docs/ENVIRONMENT_BASELINE.md) first.

Secrets (connection strings, JWT keys, SMTP, admin seed password) live in `dotnet user-secrets` or environment variables, never in the repository.

## Deployment

See [DEPLOYMENT.md](DEPLOYMENT.md), [DEPLOYMENT_GUIDE.md](DEPLOYMENT_GUIDE.md), [VERCEL_DEPLOYMENT.md](VERCEL_DEPLOYMENT.md), [MONSTERASP_DEPLOYMENT.md](MONSTERASP_DEPLOYMENT.md) and [docs/SECURITY_TODO.md](docs/SECURITY_TODO.md). Hosting changes go through the CTO. Database changes use EF Core migrations only; the SQL scripts in `docs/archive/sql/` are old and must not be run.

## License

Proprietary. All rights reserved © 2026 DealZone.
