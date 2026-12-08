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
