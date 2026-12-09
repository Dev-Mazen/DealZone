# Security TODO (for Omar)

P0 item 7 moved the secrets out of the current files. **The old values are still in git history.** The repo has a GitHub remote, so treat them as leaked. Nothing below was done automatically, and git history was not touched.

## 1. What was found (file names only)

| What | Where (current state) | Status |
|---|---|---|
| Development JWT signing key | `backend/src/DealZone.Api/appsettings.Development.json`, `JwtSettings.cs` (default value), `DependencyInjection.cs`, one integration test, a prefix in `backend/docs/BACKEND_READINESS.md` | Removed from all tracked files. The startup check now compares a SHA-256 hash of the old key, so the old key is still refused. |
| Hosting SQL Server connection string (server, database, user, password) | `MONSTERASP_DEPLOYMENT_GUIDE.md` (XML example and table) | Replaced with `CHANGE_ME_*` placeholders. |
| A real-looking SQL user id | `DEPLOYMENT_GUIDE.md` | Replaced with `CHANGE_ME_USER`. |
| Demo account password (local demo data, Development only) | `backend/src/DealZone.Infrastructure/Seeding/DemoDataSeeder.cs`, `DEALZONE_DEMO_GUIDE.md`, `frontend/tests/runtime-sql.browser.mjs` | Left as is: local test data. It must never be used on a shared or production database. |
| Sample request bodies with example passwords/tokens | `backend/docs/API_HANDOVER.md`, `MONSTERASP_DEPLOYMENT_GUIDE.md` (API examples) | Example values only. They do not match any seeded account. |
| False positives (HTTP header `key`/`value`, perf-profile `key`) | `frontend/vercel.json`, `VERCEL_DEPLOYMENT.md`, `FINAL_PRE_DEPLOYMENT_AUDIT.md`, `docs/performance/*` | Not secrets. |

`appsettings.json`, `appsettings.Production.json` and the new `appsettings.Example.json` contain no real secret. A test checks this (`SecretsConfigurationTests`).

## 2. Rotate (do this first)

1. **Database password on the hosting provider (MonsterASP).** Change the SQL user password in the hosting panel. Better: create a new SQL user with only the rights the app needs, then disable the old one.
2. **Production JWT key.** Generate a new random key of at least 64 characters, for example `openssl rand -base64 64`. Set it only as the environment variable `JwtSettings__SecretKey` (MonsterASP env vars or Azure App Service settings). All users will have to log in again.
3. **SMTP password / API key.** If one was ever written in any file or chat, rotate it at the provider and set `SmtpSettings__Password` as an environment variable.
4. Restart the app and check `/health`. With a missing or placeholder key, the app refuses to start; this is intended.

## 3. Local development (every developer)

`appsettings.Development.json` is no longer tracked (it is in `.gitignore`). After pulling this change:

```powershell
Copy-Item backend/src/DealZone.Api/appsettings.Example.json backend/src/DealZone.Api/appsettings.Development.json
```

```powershell
dotnet user-secrets set "JwtSettings:SecretKey" "<random 64+ chars>" --project backend/src/DealZone.Api
```

User-secrets are stored in your Windows profile, outside the repo. `UserSecretsId` was added to `DealZone.Api.csproj`. It is an ID, not a secret.

## 4. Clean git history (only if the repo was shared or pushed, which it was)

Do this after rotating. Rewriting history does not un-leak anything that someone already cloned.

1. Tell everyone to push their work. Then freeze pushes.
2. Back up: `git clone --mirror https://github.com/Dev-Mazen/DealZone.git DealZone-backup.git`
3. Write the old values into a local file outside the repo (`replacements.txt`, one value per line). Never commit this file.
4. Rewrite the history with git-filter-repo:
   `git filter-repo --replace-text ../replacements.txt`
   Or with BFG: `bfg --replace-text ../replacements.txt`
5. Force-push all branches and tags. Ask GitHub support to purge cached views, and delete old forks or PR refs if any exist.
6. Everyone re-clones; old clones must not be pushed again.

## 5. Keep it clean

- Secrets only in environment variables, Azure App Service settings or user-secrets.
- Consider a pre-commit secret scanner (gitleaks) and GitHub secret scanning.

## 6. Real client IP behind a proxy (P2 S-03, for Omar)

**The problem.** `Program.cs` calls `UseForwardedHeaders` with `X-Forwarded-For` and `X-Forwarded-Proto`, but sets no `KnownProxies` or `KnownNetworks`. By default .NET only trusts a proxy on loopback (`127.0.0.1`). On Azure App Service (or behind Cloudflare), the request reaches the app from the platform's front end, so the header is ignored and `RemoteIpAddress` is the proxy's address. The result:

- Every rate limit (login, register, password reset, resend confirmation, and the new shipping webhook limit) is shared by **all users**, because they all look like one IP. One person who fails to log in 5 times can block everyone for a minute.
- `Request.IsHttps` can be wrong, which affects HTTPS redirection and secure cookies.

Nothing was changed in code, because the right setting depends on the host. Pick **one** option:

**Option A: Azure App Service only (simplest).** Set this app setting:

```
ASPNETCORE_FORWARDEDHEADERS_ENABLED = true
```

.NET then trusts the forwarded headers from the App Service front end. Do not use this option if the app can also be reached directly from the internet without the platform proxy.

**Option B: a known proxy (for example Cloudflare in front of App Service).** Add the proxy's addresses in configuration, then read them in `Program.cs` into `ForwardedHeadersOptions.KnownNetworks` / `KnownProxies`, and set `ForwardLimit` to the number of proxies. Cloudflare publishes its ranges at its official "IP ranges" page. Keep the list in configuration, not in code.

**How to test on staging (after the change):**

1. Add a temporary log line, or use the request log, that shows `HttpContext.Connection.RemoteIpAddress`.
2. Call `/health` from two different networks (for example office Wi-Fi and mobile data). The two log lines must show two different public IPs, not the proxy's IP.
3. Try 6 wrong logins from one network. The 6th must get `429`. From the other network, a login must still work right away.
4. Check that a request over `http://` is redirected to `https://`.
5. Remove the temporary log line.

## 7. Security headers on the website itself (P2 S-05, for Omar)

The API already sends its own headers (`SecurityHeadersMiddleware`). The site's pages are static files served by the frontend host, so the host must send them. The host is not decided yet, so both versions are below. **Use the one that matches the host, and keep the values identical.**

**Vercel:** already done in `frontend/vercel.json`, the `/(.*)` block. A frontend test (`src/securityHeaders.test.jsx`) fails if one is removed.

**Azure Static Web Apps:** create `frontend/public/staticwebapp.config.json` (Vite copies `public/` into the build) with the same values:

```json
{
  "navigationFallback": { "rewrite": "/index.html", "exclude": ["/assets/*", "/images/*", "/*.{svg,png,ico,webp}"] },
  "globalHeaders": {
    "Content-Security-Policy": "<same value as in vercel.json>",
    "X-Frame-Options": "DENY",
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "strict-origin-when-cross-origin",
    "Permissions-Policy": "camera=(), microphone=(), geolocation=(), payment=(), usb=()",
    "Strict-Transport-Security": "max-age=31536000; includeSubDomains"
  },
  "routes": [
    { "route": "/assets/*", "headers": { "Cache-Control": "public, max-age=31536000, immutable" } }
  ]
}
```

**What the CSP allows, and why:**

| Directive | Value | Why |
|---|---|---|
| `script-src` | `'self'` | The build has no inline scripts (checked on the production build). |
| `style-src` | `'self' 'unsafe-inline' https://fonts.googleapis.com` | React `style={...}` attributes and the Google Fonts CSS. Remove the Google host if the fonts are self-hosted later (S-10). |
| `font-src` | `'self' https://fonts.gstatic.com` | Google Fonts files. |
| `connect-src` | `'self' https:` | The API host differs per environment (`VITE_API_BASE_URL`). **After the API domain is final, replace `https:` with that exact origin.** |
| `img-src` | `'self' data: blob: https:` | Avatars and product images come from the API or R2. Narrow to those origins once they are final. |
| `object-src` / `frame-src` | `'self' blob:` | PDFs (purchase orders, receipts) are opened as `blob:` URLs. |
| `frame-ancestors` | `'none'` | Nobody can embed the site in a frame (clickjacking). |

**Test on staging:** open the site, log in, open an order, download the purchase-order PDF and a receipt, open the shipment photo, and switch the language. The browser console must show no "Content Security Policy" errors. Check the headers with `curl -I https://<staging-domain>/`.

What was tested locally: the production build served with these headers (only change: the local `http://localhost` API added to `connect-src`). The home page rendered, the fonts loaded, and there were no CSP errors in the console. The PDF flows were not tested under the CSP locally; test them on staging.

## 8. Shipping webhook rate limit (P2 P-07)

`POST /api/shipping/webhooks/{providerCode}` now has its own policy: `RateLimiting:WebhookPermitLimit` (default 120) per client IP per `RateLimiting:WindowSeconds`. It depends on section 6: until the real client IP is known, all partners share one bucket. When a partner is signed, check their expected event rate and adjust the setting (no code change).
