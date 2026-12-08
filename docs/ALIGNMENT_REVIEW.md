# DealZone — Alignment Review (read-only)

Date: 2026-12-08 · Branch reviewed: `main` @ `b453e1d` · No code was changed.

## ملخص سريع (للمراجعة)

الموقع شغال ومبني كويس تقنياً (Clean Architecture، صلاحيات سليمة، مفيش SQL من نصوص، رفع ملفات متأمن). لكن هو مبني على **الفكرة القديمة**: تسجيل بالإيميل، شركة يا مشتري يا مورد، كل القطاعات مفتوحة، شحن من DealZone، أرقام وهمية في الصفحة الرئيسية، وكلام عن مناقصات و"ضمان دفعات". أكبر الفجوات: OTP، فلو حالات الطلب والإيصالات، فتح/قفل القطاع من الأدمن، رقم أمر الشراء DZ-0001 + PDF، ورسائل وواتساب.

| State | Count (of 16 target items) |
|---|---|
| ✅ Already aligned | 2 |
| 🔧 Exists, needs adjustment | 10 |
| ➕ Missing | 4 |

Plus: the **supplier visibility rule** is 🔧 (nothing leaks before confirmation, but nothing unlocks after either, and the buyer's exact address leaks), and the **money-flow / commission rules** are ➕.

---

## 1. Repo map and how to run

### Structure
```
DealZone/
├── backend/                     .NET 10, Clean Architecture modular monolith
│   ├── src/DealZone.Domain          entities, enums (no deps)
│   ├── src/DealZone.Application     DTOs, interfaces, FluentValidation
│   ├── src/DealZone.Infrastructure  EF Core 10 (SQL Server), services, background jobs, seeders
│   ├── src/DealZone.Api             controllers (/api/v1/...), ProblemDetails, Serilog, rate limiting
│   ├── tests/DealZone.UnitTests
│   └── tests/DealZone.IntegrationTests
├── frontend/                    React 19 + Vite 8, Tailwind 4, React Query, Zustand, react-hook-form + zod, i18next
├── docs/                        older architecture/refactoring notes
└── ~20 old status/deploy .md files at repo root (MonsterASP / Vercel era)
```

- **API style:** REST, `ApiControllerBase` → `/api/v1/[controller]`, RFC 7807 errors.
- **Auth:** email + password (ASP.NET Identity hasher), JWT access token (15 min) + rotating refresh tokens (SHA-256 hashed), email confirmation. System admin = `User.IsSystemAdmin` + `SystemAdmin` policy. Company roles: Owner/Admin/ProcurementManager/SalesManager/Member.
- **ORM:** EF Core, 24 migrations in `backend/src/DealZone.Infrastructure/Persistence/Migrations`, global soft-delete filters, RowVersion concurrency.
- **Frontend → backend:** axios instance `frontend/src/shared/api/axios.js` + per-domain services in `frontend/src/shared/api/services/`, base URL from `VITE_API_BASE_URL`.
- **Files:** `LocalFileStorageService` writes to `private-storage/` on local disk.
- **Background jobs:** offer expiry, token cleanup.

### Run locally (verified today)
```
cd backend/src/DealZone.Api && dotnet run --launch-profile http   # http://localhost:5023  (/health → 200)
cd frontend && npm run dev                                         # http://localhost:5173  (200)
```
Development startup seeds an admin, the catalog and demo data (`[Sample]` companies) into the local DB. Migrations are **not** auto-applied.

### Environment variables (names only)
- Backend: `ConnectionStrings__DefaultConnection`, `JwtSettings__SecretKey|Issuer|Audience|AccessTokenExpirationMinutes|RefreshTokenExpirationDays`, `CorsSettings__AllowedOrigins__N`, `SmtpSettings__Host|Port|Username|Password|FromEmail|FromName|FrontendBaseUrl`, `AdminSettings__SeedAdminEmail`, `FileStorage__RootPath`, `RateLimiting__*`, `Swagger__Enabled`, `PricingSettings__VatRate`, `Marketplace__AllowedCategoryCodes__N`, `ASPNETCORE_ENVIRONMENT`.
- Integration tests: `DEALZONE_TEST_SQL_CONNECTION`, `DEALZONE_TEST_SQL_SERVER`, `DEALZONE_TEST_SQL_APPROVAL`.
- Frontend: `VITE_API_BASE_URL`.

### Build and tests (today)
| Check | Result |
|---|---|
| `dotnet build` | ✅ 0 warnings, 0 errors |
| Backend unit tests | ✅ 234 / 234 |
| Backend integration tests | ⚠️ 16 pass, 126 blocked by a deliberate safety gate (need an isolated test DB via `DEALZONE_TEST_SQL_*`). Not real failures, but they don't run today. |
| `npm run build` | ✅ |
| Frontend tests (contracts + vitest) | ✅ 257 / 257 |

---

## 2. Target behaviour vs current site

| # | Target | State | What exists / what differs | Key files |
|---|---|---|---|---|
| 1 | Sign-up/login by mobile (OTP) | ➕ | Email + password + email confirmation. `User.PhoneNumber` is optional and not unique; no OTP. | `Domain/Identity/User.cs`, `Infrastructure/Services/AuthService.cs`, `Api/Controllers/AuthController.cs`, `frontend/src/pages/auth/*` |
| 2 | Roles buyer/supplier/admin; a company can be **both** | 🔧 | Admin ✅. `CompanyType` is `Buyer=1 | Supplier=2` only; migrations `CompanyTypeBuyerOrSupplierOnly` / `…StrictRequired…` deliberately removed "both". Frontend still has a `dual` nav role that the backend can't produce. | `Domain/Companies/CompanyEnums.cs`, `Company.cs`, `CompanyService.cs`, `frontend/src/components/layout/navConfig.js` |
| 3 | Supplier verification, 2 levels; commercial register NOT mandatory | 🔧 | Only document upload. Submit **requires** CommercialRegister + TaxCard. No level, no field visit, no 6-point checklist (photo+GPS, owner national ID, years active, 3 references, sample, issues invoices). | `VerificationService.cs`, `AdminService.cs`, `Domain/Companies/VerificationDocument.cs`, `frontend/src/pages/company/VerificationPage.jsx`, `pages/admin/AdminVerification*.jsx` |
| 4 | Supplier profile: name, area, categories/items, MOQ, issues invoices | 🔧 | Name ✅, governorate/city ✅. Only a free-text `IndustrySector`; no supplier→category link, no MOQ, no "issues invoices", no years active. (Catalog products exist but are a separate shop-style feature.) | `Company.cs`, `CompanyService.cs`, `frontend/src/pages/settings/CompanySettingsPage.jsx`, `pages/suppliers/CompanyProfilePage.jsx` |
| 5 | RFQ with sector field + per-sector spec templates (textiles: fabric type, material, GSM, width, colour, qty m/kg) | 🔧 | RFQ has a category + per-line category, free-text `Specifications`, unit from `UnitsOfMeasure` (m and kg exist). No sector-level template, no structured textile fields. Metals/food templates not hidden. | `Domain/Rfqs/Rfq.cs`, `RfqItem.cs`, `RfqService.cs`, `frontend/src/pages/CreateRfqPage.jsx` |
| 6 | RFQs from closed sectors accepted & stored ("we'll contact you") | ➕ | No open/closed concept. All 3 sectors are fully usable (`Marketplace:AllowedCategoryCodes = METALS, TEXTILES, FOOD`). | `appsettings.json`, `Domain/Catalog/MarketplaceCategories.cs`, `CatalogService.cs:36` |
| 7 | RFQ routed only to matching verified suppliers | 🔧 | Targeted RFQs ✅. Open RFQs notify the **first 50 approved companies of any type** (buyers included), no category/sector/area match; discovery is open to any approved company. | `RfqService.cs:450-490` (`.Take(50)`), `RfqService.cs:330` `DiscoverRfqsAsync` |
| 8 | Quote: price, delivery cost or pickup, delivery date, deposit %, validity | 🔧 | Price (items) ✅, validity ✅. Delivery = `ShippingIncluded` bool (no cost, no pickup option); `DeliveryLeadTimeDays` instead of a date; deposit only inside free-text `PaymentTerms`. | `Domain/Offers/Offer.cs`, `Application/Offers/DTOs`, `OfferService.cs`, `frontend/src/pages/offers/SubmitOfferPage.jsx`, `ReviseOfferPage.jsx` |
| 9 | Comparison: price, MOQ, delivery, badge, rating, area, completed deals | 🔧 | Buyer sees offers sorted by price with company name + area. Missing in the offer DTO/UI: verification badge/type, rating, completed-deals count, MOQ, years active. | `OfferService.cs:483` `GetOffersForRfqAsync`, `OfferDetailResponse`, `frontend/src/pages/RfqDetailPage.jsx` |
| 10 | In-platform messages before confirmation | ➕ | No messaging on RFQ/offer. (`ProductNegotiation` is a price counter-offer on catalog products, not chat.) | — |
| 11 | Selection → numbered PO `DZ-0001` PDF; both click "Confirm" | 🔧 | Accepting an offer atomically creates a `Deal` with frozen terms snapshot; both sides confirm (`ConfirmedByBuyerAtUtc`/`…SupplierAtUtc`) ✅. Number is `DEAL-yyyyMM-<random6>`, not sequential `DZ-0001`; no PDF. | `OfferService.cs:612`, `DealService.cs:145`, `Domain/Deals/Deal.cs`, `frontend/src/pages/deals/DealDetailPage.jsx` |
| 12 | Status flow `AwaitingQuotes → QuotesReceived → Confirmed → DepositPaid → Delivered → Completed → Rated`, `Disputed` after Confirmed, receipt upload | 🔧 | Current: RFQ `Draft/Published/Closed/…` + Deal `AwaitingConfirmation/Confirmed/InProgress/Completed/Cancelled/Disputed`. No `DepositPaid`/`Delivered`/`Rated`, no receipt upload + counterparty confirmation, disputes have no evidence upload. Shipment statuses exist separately. | `Domain/Deals/DealEnums.cs`, `DealService.cs`, `Domain/Rfqs/RfqEnums.cs`, `ShippingService.cs`, `DealDetailPage.jsx` |
| 13 | Ratings from both sides after completion | ✅ | `Review.Create` allows buyer↔supplier, 1–5, once per deal per company, only when `Completed`. (Will need to set `Rated` once #12 lands.) | `Domain/Reviews/Review.cs`, `ReviewService.cs`, `DealDetailPage.jsx` |
| 14 | WhatsApp notifications (quotes arrive, status change) | ➕ | In-app notifications + email only. | `NotificationService.cs`, `SmtpEmailService.cs` |
| 15 | Admin: verification queue · RFQs with no quote after 24h · disputes · open/close sector · deal log with values | 🔧 | Queue ✅, disputes ✅, deal log ≈ ✅ (analytics + `ExportDealsCsvAsync`). **Missing:** 24h no-quote list, sector open/close. | `AdminService.cs`, `AdminController.cs`, `AdminDisputesController.cs`, `frontend/src/pages/admin/*` |
| 16 | Responsive web, no mobile app | ✅ | Tailwind responsive classes throughout, AR/EN with RTL switch. Not yet checked on a real phone viewport. | `frontend/src/**` |

### Decided rules

| Rule | State | Details |
|---|---|---|
| Supplier visibility (before/after PO confirmation) | 🔧 | ✅ No counterpart phone/email/address is returned anywhere before confirmation (checked DTOs + live `/api/v1/companies`). ❌ But it **never unlocks** after both confirm (only `GET /companies/me/contact-details` exists). ❌ `RfqDetailResponse.DeliveryAddress` (buyer's exact address) is returned to every supplier who can view the RFQ (`RfqService.cs:854`). ❌ "Years active" and "verification type" aren't stored. |
| We never hold money; payment methods shown as info | ➕ | Nothing processes money ✅, but there's no payment-methods info (InstaPay limits / transfer / cash with receipt). Copy says "escrow" (see §3). |
| Commission behind a flag (OFF), rate/min/max/free deals as admin settings, e-invoice, 14-day block | ➕ | Nothing exists. Correct for now since the flag is OFF; only settings scaffolding is needed later. |
| Buyer always free | ✅ | No buyer fees anywhere. |

---

## 3. Must be removed or hidden (still present)

| Item | Where |
|---|---|
| Fake numbers | `frontend/src/pages/public/LandingPage.jsx:59-78` (1,000+ / 5,000+ / 10,000+ / 98.6%), `:81-88` invented monthly tonnage chart, `:306` "+34% YoY Growth", `:39-40` "Thousands of raw materials", `:117-122` "trusted by" industrial zones list. `AboutPage.jsx:~100-105` invented sector-share donut (chemicals 30%, polymers 18%…), `:464` "آلاف المواد", `:521` "100%". |
| Off-sector copy (chemicals, polymers, petrochemicals) | `LandingPage.jsx:67, :290`, `AboutPage.jsx:103-104` |
| Tenders / reverse bidding wording | `frontend/src/pages/RfqsPage.jsx:96-101, 123-126, 158, 167-171, 235, 282, 361`; unused asset `public/images/tenders-reverse-bidding.jpeg`. (Backend tender tables were already removed by migration `RemoveTendersAndSyncModel` ✅.) |
| Escrow / holding money wording | `frontend/src/pages/deals/DealsListPage.jsx:206-207` ("دفعات الضمان" / "escrow payment milestones"); `AboutPage.jsx:426` "بضمانات تعاقدية" (soften). |
| Ships/ports imagery | `public/images/hero-landing.jpeg` (port with ships, used as landing hero), `public/images/industrial-4.jpeg` (ships/planes), `public/brand-*.jpeg` (cargo ship; not referenced in code). No fabric/yarn imagery anywhere. |
| "DealZone is a shipping company" (DealZone-arranged fleet) | `LandingPage.jsx:50-54` ("أسطول شركاء DealZone"), `ShippingArrangement.DealZoneArranged` + `AdminShippingController.cs` / `pages/admin/AdminShippingPage.jsx` (provider assignment). Hide behind a flag. |
| Closed sectors visible/usable | Metals & Food are open everywhere (marketplace, directory, RFQ). Demo supplier "[Sample] الأهرام لتوريدات الصلب" (metals) is shown publicly in dev. |
| Shop-like flows (not in the target idea) | "Direct purchase / Buy now" + catalog product negotiation: `components/catalog/DirectPurchaseModal.jsx`, `pages/marketplace/MarketplacePage.jsx:369`, `PurchasingService.cs`, `NegotiationService.cs`. **Decision needed** (hide behind a flag vs keep). |
| Shopping cart, USD prices, school/competition logos, B2C wording | ✅ None found. |

---

## 4. Security review

| # | Finding | Severity | Where |
|---|---|---|---|
| S1 | A non-placeholder JWT signing key is committed in the Development config. Harmless only if it was never used on a shared/prod server. Move to `dotnet user-secrets`. | High (verify) | `backend/src/DealZone.Api/appsettings.Development.json` |
| S2 | A deployment guide contains connection strings whose `Password=` values are **not** placeholders (2 occurrences). Values were not printed in this review. **Omar should check and rotate the DB password**, then remove from the file (and history if real). | High (verify) | `MONSTERASP_DEPLOYMENT_GUIDE.md` |
| S3 | Buyer's exact delivery address exposed to all suppliers before confirmation. | Medium | `RfqService.cs:854` (`RfqDetailResponse.DeliveryAddress`) |
| S4 | Missing files are silently replaced by a generated "sample PDF" (and written to storage). An admin could approve verification based on a fake document. | Medium | `LocalFileStorageService.cs:64-88` |
| S5 | Open RFQs are pushed to buyer companies too (any approved company). | Low | `RfqService.cs:476-482` |
| ✅ | Authorization: spot-checked deals, offers, offer revisions, RFQ detail/list, offers-per-RFQ — all check the caller's company is a participant (returns 404/403). Company A can't read B's RFQ/offer/deal in these paths. Shipments/negotiations/reviews were not traced line-by-line; recommend tests. | — | `DealService.cs:106`, `OfferService.cs:436-516, 930`, `RfqService.cs:243-258` |
| ✅ | SQL: EF only; the one raw command is a constant `NEXT VALUE FOR` sequence; repair scripts use `sp_executesql` with parameters. | — | `RfqNumberGenerator.cs:48` |
| ✅ | Uploads: magic-byte checks (PDF/JPEG/PNG), 10 MB / 6 MB limits, path-traversal guard, storage outside web root. | — | `LocalFileStorageService.cs`, `AvatarReader.cs`, `Api/DependencyInjection.cs:29` |
| ✅ | Contact data: no counterpart contact in any API response before confirmation; public directory verified live. | — | `CompanyService.cs:489-640` |
| ✅ | Prod config: empty secrets, Swagger off, rate limiting on, CORS from config. `backups/*.bak`, `publish/`, zip are gitignored (not tracked). | — | `appsettings.Production.json`, `.gitignore` |

---

## 5. Prioritized change list (required)

Size: S ≈ < 1 day, M ≈ 1–3 days, L ≈ > 3 days. "Mig" = needs a DB migration (all additive/backwards-compatible unless noted).

### P0 — match the latest idea / security
| ID | Change | Files | Size | Mig |
|---|---|---|---|---|
| P0-1 | Remove fake stats, invented charts, "thousands", "trusted by", off-sector copy; use clear placeholders | `LandingPage.jsx`, `AboutPage.jsx` | S | No |
| P0-2 | Remove tenders/reverse-bidding and escrow wording | `RfqsPage.jsx`, `DealsListPage.jsx`, `AboutPage.jsx`, delete `tenders-reverse-bidding.jpeg` | S | No |
| P0-3 | Replace port/ship imagery with fabrics/yarns/workshops; compress | `public/images/*`, `LandingPage.jsx`, `AboutPage.jsx` (needs images from Youssef) | S | No |
| P0-4 | Hide "DealZone fleet / DealZone-arranged shipping" behind a flag | `LandingPage.jsx`, `navConfig.js`, `AdminShippingPage.jsx`, `ShippingService.cs` (flag check) | S | No |
| P0-5 | Secrets: rotate/remove (with Omar) | `appsettings.Development.json`, `MONSTERASP_DEPLOYMENT_GUIDE.md` | S | No |
| P0-6 | Sector gate: `IsOpen` on the 3 top-level sectors + admin toggle; closed sectors hidden from marketplace/directory/discovery, but RFQs still accepted & stored with "we'll contact you" message, no routing | `MaterialCategory.cs` (or new `Sector`), `CatalogService.cs`, `RfqService.cs`, `AdminCatalogController.cs`, `AdminCatalogPage.jsx`, `CreateRfqPage.jsx` | M | Yes (add column, default open=Textiles only) |
| P0-7 | Visibility: hide RFQ exact address pre-confirmation; add `GET /deals/{id}/counterparty-contact` returning mobile/WhatsApp/address only when deal ≥ `Confirmed` | `RfqService.cs`, `DealService.cs`, `DealsController.cs`, `DealDetailPage.jsx` | S–M | No |
| P0-8 | Order status flow per spec + receipt upload (deposit, balance) with counterparty confirmation, "received & matches spec", `Rated`, dispute evidence upload. Map existing statuses (`InProgress`→`Confirmed`/`DepositPaid`) in a data migration | `DealEnums.cs`, `Deal.cs`, `DealService.cs`, `ReviewService.cs`, new receipt entity, `DealDetailPage.jsx`, `AdminDisputesPage.jsx` | L | Yes (new columns + table; enum values appended, old values kept) |
| P0-9 | PO number `DZ-0001…` (sequence) + PDF with all terms | `OfferService.cs:612`, `NegotiationService.cs`, `PurchasingService.cs`, new `PoNumber` column + PDF generator | M | Yes (add column + sequence; keep `DealNumber`) |

### P1 — before launch
| ID | Change | Files | Size | Mig |
|---|---|---|---|---|
| P1-1 | Mobile + OTP sign-up/login (keep email login for existing users during transition). Needs SMS/WhatsApp provider decision + cost (Omar) | `User.cs`, `AuthService.cs`, `AuthController.cs`, `pages/auth/*` | L | Yes (unique phone, OTP table) |
| P1-2 | Company can be buyer **and** supplier | `CompanyEnums.cs` (add `Both=3` or flags), `CompanyService.cs`, all `CompanyType ==` checks, onboarding/settings pages | M | Yes (enum value added; no data change) |
| P1-3 | Verification L1/L2: CR optional, field-visit record with 6-point checklist (photo+GPS, owner ID, years active, 3 references, sample, issues invoices), badge type | `VerificationService.cs`, `AdminService.cs`, new `FieldVisit` entity, `Company.cs` (`VerificationLevel`), admin + company verification pages | M–L | Yes |
| P1-4 | Supplier profile: sectors/categories served, MOQ, issues invoices, years active | `Company.cs` + supplier-categories table, `CompanyService.cs`, settings/profile pages | M | Yes |
| P1-5 | RFQ routing to matching verified **suppliers** (sector/category, optionally area); replace `.Take(50)` | `RfqService.cs`, `RfqQueryExtensions` | M | No (uses P1-4) |
| P1-6 | Textile RFQ template (fabric type, material, GSM, width, colour, qty in m/kg); metals/food templates defined but hidden while closed | `RfqItem.cs` (`SpecsJson`), `CreateRfqPage.jsx`, validators | M | Yes (nullable column) |
| P1-7 | Quote fields: delivery cost or pickup, delivery date, deposit % | `Offer.cs`, offer DTOs/validators, `SubmitOfferPage.jsx`, `ReviseOfferPage.jsx` | M | Yes (nullable columns) |
| P1-8 | Comparison screen: add badge/type, rating, completed deals, MOQ, years active, area | `OfferService.cs`, `OfferDetailResponse`, `RfqDetailPage.jsx` | S–M | No |
| P1-9 | In-platform messages per RFQ/offer thread (text only; block phone numbers before confirmation) | new `Message` entity/service/controller, RFQ/offer pages | M | Yes |
| P1-10 | WhatsApp notifications (quote received, status change) via a provider behind `INotificationChannel` | `NotificationService.cs`, new adapter | M | No (maybe opt-in column) |
| P1-11 | Admin: "RFQs with no quote after 24h" list | `AdminService.cs`, `AdminController.cs`, admin page | S | No |
| P1-12 | Payment-methods info panel (InstaPay limits, transfer/cheque, cash + signed receipt) on confirmed deals | `DealDetailPage.jsx` (static, admin-editable later) | S | No |
| P1-13 | Remove fake "sample PDF" fallback on missing files | `LocalFileStorageService.cs` | S | No |
| P1-14 | Decide on Direct purchase / product negotiation (hide behind flag?) | `MarketplacePage.jsx`, `DirectPurchaseModal.jsx`, `navConfig.js` | S | No |

### P2 — later
| ID | Change | Size | Mig |
|---|---|---|---|
| P2-1 | Commission feature flag (OFF) + admin settings (rate, min, max, free deals), e-invoice on delivery date due in 7 days, block new RFQs to supplier after 14 days overdue | L | Yes |
| P2-2 | Deal log page in admin (filters, values) beyond CSV export | S | No |
| P2-3 | File storage adapter for Cloudflare R2 (local disk won't survive App Service redeploys) — with Omar | M | No |

---

## 6. Improvements (proposals — not applied)

Quick wins first.

| # | Problem | Suggestion | Impact | Effort | Risk |
|---|---|---|---|---|---|
| I1 | Public images are 0.6–1 MB JPEGs each (~13 MB in `public/images`); slow on mobile data | Convert to WebP/AVIF, ~1600px max, `srcset` + `loading="lazy"` (hero eager) | High | S | Low |
| I2 | `index.html` is `lang="en" dir="ltr"`; RTL set later in JS → layout flash for Arabic users | Default `lang="ar" dir="rtl"` | Medium | S | Low |
| I3 | Integration tests never run (126 gated) | Add a disposable SQL Server (LocalDB or Docker) config and a script that sets `DEALZONE_TEST_SQL_*` | High | S | Low |
| I4 | ~20 stale status/deploy `.md` files at repo root (MonsterASP, Vercel) confuse newcomers and one may hold a secret | Move to `docs/archive/` after S2 is resolved | Medium | S | Low |
| I5 | Governorate lists duplicated in 4+ files | Use `constants/governorates.js` everywhere | Low | S | Low |
| I6 | Dead demo/showcase components ship in the repo (`DesignSystemTest.jsx`, `ButtonShowcase.jsx`, `InputShowcase.jsx`, `*.demo.jsx`, `ButtonTestPage`) | Remove or move to a dev-only folder | Low | S | Low |
| I7 | VAT "14%" hard-coded in UI label while backend reads `PricingSettings:VatRate` | Read the rate from the API | Low | S | Low |
| I8 | RFQ form asks for many fields (title, closing date, address, budget, per-line category/material/specs/unit/price) — heavy on mobile | With the textile template (P1-6): 1 screen, sensible defaults (closing date +7 days), address = company area | High | M | Low |
| I9 | RFQ publish sends notifications in a loop (one query set per supplier) | Batch insert notifications | Medium | S | Low |
| I10 | Public company profile runs 5–6 sequential queries | Combine counts into one projection; add index on `Reviews(TargetCompanyId)` / `Deals(SupplierCompanyId, Status)` if missing | Low | S | Low |
| I11 | Prod logs go to console only | Azure App Service log stream is enough for Phase 0; add App Insights only if within budget | Low | S | Low |
| I12 | Hosting docs target MonsterASP/Vercel; target is Azure App Service + Azure SQL free + R2 | Align deploy docs/config with Omar's plan | Medium | M | Medium (infra) |

---

## 7. Addendum (2026-12-09): geography and hard-coded values

Context: CLAUDE.md now says "nothing is hard-limited" and "all of Egypt from day one; never restrict by governorate". Nothing below has been changed yet; this is the inventory.

### 7.1 Geography limits found

| # | Finding | Where | Restricts users today? |
|---|---|---|---|
| G1 | Supplier directory governorate filter lists only **12** governorates, English labels only, and 3 spellings differ from the backend list (`Qalyubia`/`Qaliubiya`, `Menoufia`/`Menofia`, `Asyut`/`Assiut`), so those filters may return nothing | `frontend/src/pages/suppliers/SupplierDirectoryPage.jsx:40-53` | Yes (search) |
| G2 | Backend governorates are a static C# list (all 27 present ✅). Validators accept any of the 27, so there's no restriction, but adding areas or another country needs a code change | `backend/src/DealZone.Domain/Common/EgyptGovernorates.cs`, `Application/Companies/Validators/CompanyValidators.cs:29,90`, `Application/Rfqs/Validators/RfqValidators.cs:47,122`, `CompanyService.cs:519` | No |
| G3 | 4 more separate frontend lists (all 27 ✅) plus an **unused** `constants/governorates.js` (28 entries) | `pages/CreateRfqPage.jsx:~20`, `pages/company/CompanyOnboardingPage.jsx:~100`, `pages/settings/CompanySettingsPage.jsx:~40`, `constants/governorates.js` | No |
| G4 | Quotes have no "Delivers to" (governorates / all Egypt / pickup) | `Domain/Offers/Offer.cs` (covered by P1-7) | — |
| G5 | No admin metric "share of RFQs that received quotes, per governorate" | `AdminService.cs` | — |
| G6 | Marketing copy "نبدأ في القاهرة والجيزة" | Landing/About cards (**fixed in this branch** → "متاحة في كل محافظات مصر") | Copy only |

### 7.2 Hard-coded values that should be data or settings

| # | Value | Where it's hard-coded today | Target | Size | Mig |
|---|---|---|---|---|---|
| H1 | **Sectors** (TEXTILES / FOOD / METALS) and their names | `Domain/Catalog/MarketplaceCategories.cs`; fallback list in `CatalogService.cs:37`; `appsettings.json` `Marketplace:AllowedCategoryCodes`; `frontend/src/pages/catalog/CatalogPage.jsx:97` | Top-level rows in `MaterialCategories` + `IsOpen` flag managed in admin (= P0-6) | M | Yes |
| H2 | **Supplier "industry sector"** dropdown with off-sector values (polymers, chemicals, packaging, electrical…) and free-text `Company.IndustrySector` | `pages/suppliers/SupplierDirectoryPage.jsx:29-37`, `Domain/Companies/Company.cs` | Filter by sector/category from the API; supplier↔category link (= P1-4) | S (UI) / M (link) | link: Yes |
| H3 | **Governorates** (5 lists, see 7.1) | `EgyptGovernorates.cs` + 4 frontend lists | `Countries` + `Governorates` tables seeded with 27, served by `GET /api/v1/geo/governorates`; one frontend hook | M | Yes (new tables, keep string columns) |
| H4 | **Per-sector spec templates** | Don't exist (free-text `Specifications`) | Template JSON per sector in DB (= P1-6) | M | Yes |
| H5 | **Units** (`MaterialUnit` enum alongside `UnitsOfMeasure` table) | `Domain/Rfqs/RfqEnums.cs` | Use only the `UnitsOfMeasure` table; keep enum for old rows | S | No |
| H6 | **Order/deal statuses**: C# enums ✅, but the frontend compares status strings in 10 files (44 places) + its own label map | `utils/statusLabels.js`, `DealDetailPage.jsx`, `DealsListPage.jsx`, `RfqDetailPage.jsx`, `MyOffersPage.jsx`, `SubmitOfferPage.jsx`, `AdminDisputesPage.jsx`, `SupplierProductsPage.jsx`, `CompanySettingsPage.jsx`, `Avatar.jsx` | One status map module (status → label, colour, allowed actions); backend returns allowed actions (do it together with P0-8) | M | No |
| H7 | **Shipment statuses** and **DealZone-arranged** shipping | `Domain/Shipping/ShippingEnums.cs`, `ShippingService.cs` | Normalized statuses + provider interface (= item 16) | L | Yes |
| H8 | **Commission** | Doesn't exist; must never be a constant | Admin settings table + feature flag (= item 15) | M | Yes |
| H9 | **VAT 14%**: config ✅ (`PricingSettings:VatRate`) but also entity default `0.14m`, DB default, and a "14%" UI label | `Domain/Purchasing/DirectPurchase.cs:42`, `PurchasingConfigurations.cs:43`, `components/catalog/DirectPurchaseModal.jsx:280` | Read the rate from config/API only (feature is hidden in item 2 anyway) | S | No |
| H10 | **Required verification documents** (CR + Tax Card) | `VerificationService.cs:228-240` | Rules per verification level (= item 12) | M | Yes |
| H11 | **RFQ broadcast cap** `.Take(50)` | `RfqService.cs:480` | Routing by sector/category (= item 5) | M | No |
| H12 | **Default RFQ closing +7 days**, catalog purchase validity +30 days, email-confirm 24 h, reset 1 h | `RfqService.cs:619`, `PurchasingService.cs:249`, `AuthService.cs:82,95,445,470` | Options in `appsettings` (keep same defaults) | S | No |
| H13 | **Upload limits** (10 MB docs, 6 MB avatar request, 5 MB avatar) | `Api/DependencyInjection.cs:14`, `VerificationService.cs:19`, `AuthController.cs:165`, `AvatarImage.cs:8` | One `UploadSettings` options class | S | No |
| H14 | **Currency "EGP"** as default in ~15 places | Entities, DTOs, services, EF configs | Keep EGP as the only currency for now; centralise in one constant/setting | S | No |
| H15 | **Company roles** (Owner/Admin/ProcurementManager/SalesManager/Member) and role checks per action | `Domain/Companies/CompanyEnums.cs`, services | Fine as an enum for now; move "who can do what" into one policy map later | M | No |
| H16 | **UI text inline**: ~950 `isAr ? '…' : '…'` ternaries in 40 files; only a small part is in the i18n table (`hooks/useTranslation.js`). The item-1 copy edits followed the existing inline pattern | Most pages | Move to i18n keys page by page, starting with public pages | L (do gradually) | No |

Quick wins: H5, H9, H12, H13, H14 (all S, no migration). The rest are part of the P0/P1 items above.

---

## Next step
Waiting for Youssef's approval. Suggested order: P0-1 → P0-2 → P0-3 → P0-4 (small, copy/images, no migration), then P0-5 with Omar, then P0-6 / P0-7, then P0-8 / P0-9.
