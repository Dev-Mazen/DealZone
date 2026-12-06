# Profile avatars

Profile pictures are optional. In My Profile → Edit Profile, users can select and preview a replacement or mark the current image for removal, then save it with the rest of the form. Uploading an avatar makes the image viewable by anyone with its URL.

## API and storage

- Existing JSON `PUT /api/v1/auth/profile` remains supported. It preserves the current picture.
- Authenticated multipart `PUT /api/v1/auth/profile/avatar` accepts `fullName`, optional `phoneNumber` and `preferredLanguage`, and either the `avatar` file or `removeAvatar=true`. It returns the updated profile, including nullable `avatarUrl`. Ownership comes from the authenticated account. The OpenAPI document describes the multipart operation.
- `GET /api/v1/avatars/{key}` serves only the normalized WebP for an active user's current random key. It returns 404 for a missing, replaced or removed picture. Avatar responses are not cacheable.
- Uploads are capped at 5 MiB, 4096 pixels per side and 12 megapixels. SkiaSharp identifies and decodes JPEG, PNG or WebP by content. The server re-encodes pixels as WebP, at most 384 pixels per side, discarding original file metadata and bytes. Animated images are stored as a still.
- The existing SQL Server stores the image in `UserAvatars`, one row per user. `Users.AvatarKey` is optional, unique when present, and checked for concurrent changes. EF saves the image and profile together; a failed write rolls back both. Replacement overwrites the previous image row and invalidates its key; removal deletes only the avatar row and clears the key. There is no new storage service or credential.

## Deployment

1. Back up the database and apply outstanding EF migrations through `20261119191747_AddOptionalProfileAvatar`. For a database already through `20261115145251_AddEmailVerificationTableAndPreferredLanguage`, review and apply `backend/deploy/add-profile-avatar.sql`. The script is idempotent for that baseline. The migration creates one table, one nullable column and one filtered index. Existing accounts require no backfill. Rolling down this migration discards saved avatars.
2. Publish and deploy the backend using the same IIS architecture as the published SkiaSharp native assets. Keep the publish folder's native runtime files. The checked-in IIS upload limit of 10 MiB exceeds the endpoint's 6 MiB multipart limit.
3. Build and deploy the frontend with its existing `VITE_API_BASE_URL` pointing to the deployed HTTPS API and keep the frontend origin in the API's CORS settings. Use an HTTPS API URL when the frontend is served over HTTPS.
4. On staging, verify upload, replacement, removal and an older account with no avatar. Confirm the hosted process can load the native decoder and check SQL Server usage against the existing hosting quota. Production migration and deployment were not run from this workspace.

## Identity coverage

| Surface | Identity shown |
| --- | --- |
| Main header, user menu, sidebar and profile | Signed-in user |
| Company dashboard greeting and admin portal header | Signed-in user |
| Company member management | Each listed member |
| Verification decision history | The administrator who made the decision |
| Negotiation revision history | The account that proposed that revision |
| Marketplace, deals, RFQs, offers, reviews, notifications and activity | Company or event identity where no individual is displayed; existing company branding and event icons are retained |

## Reproducing the checks

- Run the backend integration test with `dotnet test backend/tests/DealZone.IntegrationTests --filter FullyQualifiedName~ProfileAvatarIntegrationTests`. It creates and removes a uniquely named local SQL Server test database and never uses the configured application database.
- Start Vite on port 5187 and run `node frontend/tests/profile-avatar.browser.mjs` with Playwright installed separately. Set `DEALZONE_PLAYWRIGHT` to its package path if needed, and `DEALZONE_CHROME` to a local Chromium executable to use one in place of Playwright's bundled browser. `DEALZONE_FRONTEND` can override the local Vite URL. This test stubs the API and covers preview, save, live identity updates, failed-image fallback and removal.
