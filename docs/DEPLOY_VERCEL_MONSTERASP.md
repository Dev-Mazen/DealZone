<!--
ملخص بالعربي: خطوات رفع الفرونت على Vercel والباك على MonsterASP، بالترتيب.
الاستضافة دي محتاجة تأكيد من عمر الأول (CLAUDE.md بيقول Azure هو المخطط).
-->

# Deploy: frontend on Vercel, API on MonsterASP

**Status:** checklist, not yet executed. **Confirm the hosting choice with Omar first.** `CLAUDE.md` lists Azure as the planned host. This setup is a pilot alternative.

Do the steps in order. Never paste a secret value into this file, a commit or a chat.

## 0. Before anything (Omar)

1. **Rotate the leaked secrets** (`docs/SECURITY_TODO.md` §2). The old MonsterASP DB password and the old dev JWT key are in git history.
   - Create a new SQL user with a new password and disable the old one.
   - Generate a new JWT key of 64+ random characters.
2. Pick the domains:
   - API, for example `dealzone-api.runasp.net` or a custom subdomain.
   - Site, for example `dealzone.vercel.app` or a custom domain.
   Both are needed below.

## 1. Database (MonsterASP MSSQL)

1. **If the database already has real data, back it up first** (MonsterASP panel → Databases → Backup). Don't continue without a backup.
2. Generate the idempotent script from the commit you are deploying:

   ```powershell
   dotnet ef migrations script --idempotent -p backend/src/DealZone.Infrastructure -s backend/src/DealZone.Api -o DealZone_Idempotent_Migrations.sql
   ```

   It covers all 50 migrations and applies only the ones not yet recorded in `__EFMigrationsHistory`.
3. Data migrations inside it:
   - **`NormalizeStoredMobiles`**: on an **existing** database, it needs Youssef's approval and a backup first (`docs/reports/PHONE_NORMALIZATION_P02.md`). On a new, empty database it does nothing.
   - `UnifyOrderStatuses`: see `docs/DECISIONS_P1A.md`.
   - `AssignExistingCompaniesToTextiles`.
4. Run the script in SSMS or Azure Data Studio against the MonsterASP database. Don't keep it in the repo; generate it fresh for every deploy.

The API does **not** migrate on startup. Every deploy that adds a migration repeats step 2 and step 4 before the new API goes live.

On every start, in every environment, the API ensures the reference data idempotently (`CatalogSeeder`, `includeSamples: false`):
- Units of measure.
- The three sectors with their spec templates. Textiles is open; food and metals are closed.

Sample materials and products, demo data, and the archiving of legacy categories run in Development only.

## 2. API (MonsterASP)

### Publish

```powershell
dotnet publish backend/src/DealZone.Api -c Release -o publish-api
```

- Upload with Web Deploy, or upload `publish-api/` by FTP.
- With Web Deploy, the project's `MsDeploySkipRules` keep `private-storage/` and `logs/` on the server even when "remove additional files" is on.
- **With FTP, never delete `private-storage/` on the server.** It holds all uploads: receipts, verification documents and photos.

### Settings (MonsterASP panel → environment variables)

Required. The app refuses to start without the JWT key.

| Name | Value |
|---|---|
| `ConnectionStrings__DefaultConnection` | new SQL user from step 0 |
| `JwtSettings__SecretKey` | new 64+ char key |
| `CorsSettings__AllowedOrigins__0` | exact site origin, e.g. `https://dealzone.vercel.app` (no trailing slash) |
| `SmtpSettings__FrontendBaseUrl` | same site origin (used in email links) |
| `SmtpSettings__Host`, `__Port`, `__Username`, `__Password`, `__FromEmail` | email provider |
| `AdminSettings__SeedAdminEmail` | the admin's email. Register that account on the site first, then restart the API; on start it is promoted to admin (`AdminUserSeeder`) |

Recommended:

| Name | Value | Why |
|---|---|---|
| `FileStorage__RootPath` | an absolute folder **outside** the site folder, if MonsterASP gives one | Uploads survive any redeploy. If not available, keep the default and rely on the skip rules. |
| `Notifications__BackfillTemplates` | `false` after the first successful start | Avoids a full scan on every start. |
| `Features__EmailNotifications` | `true` once SMTP works | |

The feature flags (`Features__*`) keep the values in `appsettings.json` unless overridden. Commission stays OFF.

### Keep it awake

The free plan stops the app when there is no traffic. While it sleeps, the background jobs stop too:
- The email outbox.
- Offer expiry.
- The ETA-passed admin alert.
- Token cleanup.

Add a free uptime monitor (for example UptimeRobot) that calls `https://<api-domain>/health` every 5 minutes.

### Disk

The free plan has 1 GB for code and uploads together. Watch the size of `private-storage/` and back it up regularly (FTP download). Cloudflare R2 is the planned move (`IFileStorageService` is already the seam).

## 3. Frontend (Vercel)

1. Import the repo. Root directory: `frontend`. Framework: Vite. Build: `npm run build`. Output: `dist`.
2. Environment variable, **required**:

   ```
   VITE_API_BASE_URL = https://<api-domain>/api/v1
   ```

   Without it the production build calls `/api/v1` on Vercel itself and every data page fails (`src/shared/api/axios.js`). It is a build-time value, so redeploy after changing it.
3. `vercel.json` already has the SPA rewrite, cache headers and security headers (CSP etc.).
4. After the API domain is final, narrow the CSP in `vercel.json`:
   - `connect-src` from `https:` to the API origin.
   - `img-src` to the API origin.
   (`docs/SECURITY_TODO.md` §7)

## 4. Smoke test after deploy

1. `https://<api-domain>/health` returns healthy.
2. Open the site in Arabic and in English. The browser console shows no CORS or CSP errors.
3. Register a buyer and a supplier. The confirmation email arrives and its link opens the Vercel site.
4. Supplier: upload a verification document. Admin: open it from the verification queue.
5. RFQ → quote → select → PO DZ-xxxx PDF downloads → both confirm → upload a receipt → open the receipt.
6. Six wrong logins from one network get `429`, and a login from another network still works. If both are blocked, the app sees one IP for everyone: apply `docs/SECURITY_TODO.md` §6.
7. Redeploy the API once, then check that an uploaded file still opens.

## Not covered here

- Privacy policy and terms pages (Law 151/2020): the text is needed from Youssef.
- Real homepage images: `docs/IMAGES_TODO.md`.
