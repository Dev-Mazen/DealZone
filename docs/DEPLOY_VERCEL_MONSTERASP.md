<!--
ملخص بالعربي: خطوات رفع الفرونت على Vercel والباك على MonsterASP، بالترتيب.
الاستضافة دي محتاجة تأكيد من عمر الأول (CLAUDE.md بيقول Azure هو المخطط).
-->

# Deploy: frontend on Vercel, API on MonsterASP

**Status:** checklist, not yet executed. **Confirm the hosting choice with Omar first.** `CLAUDE.md` lists Azure as the planned host. This setup is a pilot alternative.

Do the steps in order. Never paste a secret value into this file, a commit or a chat.

> MonsterASP has no settings screen: secrets go into the server's `web.config` (§2).

## 0. Before anything (Omar)

1. **Rotate the leaked secrets** (`docs/SECURITY_TODO.md` §2). The old MonsterASP DB password and the old dev JWT key are in git history.
   - Create a new SQL user with a new password and disable the old one.
   - Generate a new JWT key of 64+ random characters.
2. Pick the domains:
   - API, for example `dealzone-api.runasp.net` or a custom subdomain.
   - Site: `https://deal-zone-one.vercel.app` (already set in `appsettings.Production.json`).
   Both are needed below.

## 1. Database (MonsterASP MSSQL)

1. **If the database already has real data, back it up first** (MonsterASP panel → Databases → Backup). Don't continue without a backup.
2. Generate the idempotent script from the commit you are deploying:

   ```powershell
   dotnet ef migrations script --idempotent -p backend/src/DealZone.Infrastructure -s backend/src/DealZone.Api -o DealZone_Idempotent_Migrations.sql
   ```

   It covers all 50 migrations and applies only the ones not yet recorded in `__EFMigrationsHistory`.
   EF writes the file with a UTF-8 BOM. If you paste it into a web query tool, remove the first invisible character, or you get "Incorrect syntax near ''" on line 1. In SSMS, open the file instead of pasting. With sqlcmd, pass `-I` (QUOTED_IDENTIFIER ON).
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

### Settings: in `web.config` on the server

MonsterASP has no environment-variables screen, so the settings go into the `<environmentVariables>` block of the **server's** `web.config` (IIS passes them to the app).

**What changed since the November deploy:**
- In November the API ran with a JWT key that was built into the code. That key is public in git history.
- Since the security fix (P0 item 7, 2026-12-09), the API refuses to start with that old key, or with no key at all.
- So the server's `web.config` must now carry a new key. Everything else works as before.

Edit `web.config` **on the server** (MonsterASP File Manager or FTP). **Never put these values into the `web.config` in the repo.**

```xml
<environmentVariables>
  <environmentVariable name="ASPNETCORE_ENVIRONMENT" value="Production" />
  <environmentVariable name="ConnectionStrings__DefaultConnection" value="CHANGE_ME" />
  <environmentVariable name="JwtSettings__SecretKey" value="CHANGE_ME_64_RANDOM_CHARS" />
  <environmentVariable name="CorsSettings__AllowedOrigins__0" value="https://deal-zone-one.vercel.app" />
  <environmentVariable name="SmtpSettings__FrontendBaseUrl" value="https://deal-zone-one.vercel.app" />
  <environmentVariable name="SmtpSettings__Password" value="CHANGE_ME_GMAIL_APP_PASSWORD" />
  <environmentVariable name="AdminSettings__SeedAdminEmail" value="CHANGE_ME" />
</environmentVariables>
```

- `CorsSettings__AllowedOrigins__0` and `SmtpSettings__FrontendBaseUrl` are the exact Vercel site address, with no trailing slash. With a wrong origin, every request from the site is refused.
- `AdminSettings__SeedAdminEmail`: register that account on the site first, then restart the API. On start it is promoted to admin.
- The SMTP host, port, username and sender are already in `appsettings.Production.json` (Gmail, see §5). Only the password goes here.

**Every publish overwrites `web.config` with the repo version, which has no secrets.**
1. Keep your filled server copy saved **outside the repo** (for example in a password manager).
2. Re-apply it after each upload.
3. If the site shows HTTP 500.30 after a publish, this is the first thing to check.

Optional:

| Name | Value | Why |
|---|---|---|
| `FileStorage__RootPath` | an absolute folder **outside** the site folder, if MonsterASP gives one | Uploads survive any redeploy. Otherwise keep the default and rely on the skip rules. |
| `Notifications__BackfillTemplates` | `false` after the first successful start | Avoids a full scan on every start. |
| `Features__EmailNotifications` | `true` once Gmail sending works | |

Feature flags keep the values in `appsettings.json` unless overridden. Commission stays OFF.

If the database is not migrated yet, the API still starts. It logs "Startup seeding failed" and pages that need the new tables fail. Run the migration script (§1), then restart the site.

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

## 5. How-to for the manual steps

### New JWT key (run locally; paste only into the MonsterASP setting)

```powershell
$b = New-Object byte[] 64; [Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($b); [Convert]::ToBase64String($b)
```

### Email: Gmail (`contactdealzoneinfo@gmail.com`)

We don't own a domain yet, so emails are sent from the company Gmail. Host `smtp.gmail.com`, port 587, SSL on, and the username and sender are already set in `appsettings.Production.json`. Only the password is needed, and it is **not** the normal Gmail password:

1. Sign in to that Gmail account and turn on 2-Step Verification (Google Account → Security).
2. Google Account → Security → **App passwords** → create one named "DealZone API". Google shows a 16-letter password once.
3. Put it in the server `web.config` as `SmtpSettings__Password` (§2), with no spaces. Never put it in the repo or in a chat.
4. Restart the site, register a test account, and check that the confirmation email arrives (look in spam too).

Limits:
- Gmail allows about 500 emails per day. Enough for the pilot.
- If Google blocks the sign-in, check that the App password is used, not the account password.

When we own a domain, move to a sending provider with that domain: change `Host`, `Username` and `FromEmail`, and add the provider's SPF/DKIM records.

### Uptime monitor

UptimeRobot (free) setup:
- Monitor type: HTTP(s).
- URL: `https://<api-domain>/health`.
- Interval: 5 minutes.
- Add an email alert to Omar.

The monitor also tells us when the API is down.

## 6. Privacy policy and terms (`/privacy`, `/terms`)

The pages exist in Arabic and English. They are **OFF** behind the `LegalPages` flag: the routes, the footer links and the registration line are hidden. To turn them on after approval, add `<environmentVariable name="Features__LegalPages" value="true" />` to the server `web.config`. **The text is a draft written from what the code actually collects and does. A lawyer must review it before launch.** Replace the remaining placeholders in `frontend/src/hooks/useTranslation.js` (search for `[`):

- `legal.lastUpdated`: the approval date.
- `legal.privacy.who.body`: the legal company name and address.
- `legal.privacy.keep.body`: how long deal records are kept.

Also confirm with the lawyer:
- The future-commission wording (`legal.terms.fees.body`).
- The court clause (`legal.terms.law.body`).

## Not covered here

- Real homepage images: `docs/IMAGES_TODO.md`.
