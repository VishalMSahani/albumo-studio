# Albumo Studio

The separate Studio frontend from the [implementation plan](../frontend_album/STUDIO_IMPLEMENTATION_PLAN.md). The storefront handoff, private photo collection, QR guest uploads and saved digital editor are implemented. The saved album cart and storefront checkout are also implemented; supplier print validation, AI and final production proofs remain later milestones.

## Run locally

Use Node 22 or newer and npm. In PowerShell:

```powershell
cd "C:\Vishal Sahani\Photo Print\website\studio_album"
npm.cmd ci
Copy-Item .env.example .env.local
npm.cmd run dev
```

Open **http://localhost:3001**. The existing storefront runs on 3000, admin normally on 3002, and the existing backend on 4000. The Studio shell and sample workspace remain usable when the API is offline; the account area shows its unavailable state.

The `@albumo/tokens` file dependency is bundled in `vendor/albumo-tokens`, so this repository can be cloned, installed and deployed independently.

Keep the checked-in `.npmrc`: `install-links=true` installs tokens as a local copy,
allowing each app's bundler to stay inside its own directory. After a token change,
bump the shared package version and run `npm install @albumo/tokens` in each app.
Tailwind source scanning is restricted to `src`; persistent Turbopack dev caching
is disabled to avoid the cache-compaction stalls observed on the storefront.

## Implemented now

- Next.js 16.2.6 App Router, React 19, strict TypeScript, Tailwind 4 and ESLint.
- Shared colours and font-family tokens consumed by both Studio and storefront.
- Minimal glass header with My albums, Cart and account links; no sidebar. The album shelf opens configured products through New album. Loading/error/not-found states, skip link and reduced-motion support are retained.
- `/workspace`: clearly labelled illustrative spreads with working selection and zoom/reset. It creates no customer album and saves nothing.
- Existing API cookie-session transport with CSRF and bounded refresh retries, adapted from the storefront. No tokens in local storage.
- Client account bootstrap via `GET /api/auth/me`; signed-out, connected and unavailable states. Focus rechecks the account after returning from the storefront.
- Sign-in/account links go to the existing storefront. After signing in there, return to Studio; a dedicated sign-in return handoff is not implemented yet. No duplicate identity provider or broad-domain auth cookie was added.
- Public-origin validation, no-index metadata/headers and a local fixture browser runner.
- Account-backed album dashboard with active/archived shelves and pagination.
- `/new`: save a name and occasion; creation retries reuse the same request key after a lost response.
- `/projects/:id`: load, rename, change occasion, archive and restore a saved draft. Stale saves return a conflict; the form keeps typed changes while loading the current revision.
- Shared account bootstrap for navigation/private screens. Changing accounts remounts private screens so the previous account's project state is cleared.

The additive Studio project migration and API are in the sibling backend; see [backend/STUDIO.md](../backend/STUDIO.md) for rollout and the exact API. **The migration is applied to the existing Neon database**, as authorized on 23 October. Start/restart the updated backend to serve the new routes. An unavailable database shows a recoverable error, never a pretend saved state.

The current flow is storefront **Design Now** -> `/start` -> `/projects/:id/photos` -> `/projects/:id/edit`. Friends use `/collect/:inviteId#secret`, an upload-only page with no account session/library access. Twenty pages need 24 ready photos, with 26 recommended. Owner updates arrive every four seconds; the minimum starts a cancellable design countdown.

Start `npm.cmd run studio:worker` from the backend in a separate terminal. It is required to turn uploaded originals into READY photos and previews. JPEG/PNG/WebP are supported; HEIC currently needs export to JPEG. The worker and API share the existing private R2 storage and database.

Photos, Design, Preview and Cart are shown as a compact progress indicator. The editor centres the book above a horizontal page strip and editing tools; photo position and album specifications expand on demand. Preview hides editing controls.

The real editor offers Everyday/Travel/Celebration templates, initial auto-layout, photo placement, captions, crop positioning, page order, undo/redo, autosave and preview. `/workspace` is still a separate illustrative sample. Customer photos/documents are not persisted in browser storage. In saved preview mode, **Add to cart** takes the album and its configuration to the main website for delivery and checkout. AI and approved print proof/export remain pending.

## Environment and backend

| Variable | Development default | Production example |
| --- | --- | --- |
| `NEXT_PUBLIC_API_URL` | `http://localhost:4000` | `https://api.albumo.in` |
| `NEXT_PUBLIC_STOREFRONT_URL` | `http://localhost:3000` | `https://albumo.in` |

Production requires explicit HTTPS origins with no path/query/credentials. These are public values embedded by Next.js at build time; do not put database, storage, OTP, payment or AI secrets here.

The backend already permits localhost:3001 in its development origin list. Confirm `CORS_ALLOWED_ORIGINS` includes the exact deployed Studio origin and preserve existing credentialed CORS/CSRF rules. Production auth remains on the API host: the browser sends API cookies with `credentials: include`; the Studio server-rendered shell does not read them. Do not change `COOKIE_DOMAIN` for this setup. Mobile testing against a different hostname requires an explicitly permitted backend origin and a consistent local API host.

No `.env` files or database settings in the backend were changed. Before launch, validate auth refresh/logout across both origins and the chosen production browser configuration.

## Checks

```powershell
npm.cmd run lint
npm.cmd run typecheck
npm.cmd test
npm.cmd run test:browser
$env:NEXT_PUBLIC_API_URL = "https://api.albumo.in"
$env:NEXT_PUBLIC_STOREFRONT_URL = "https://albumo.in"
npm.cmd run build
npm.cmd run start
```

Build requires no API connection. Public values in `.env.local` must also be valid for a production build; environment variables set in the shell take precedence. The browser runner starts isolated fixture servers on 3109/4107 and a disposable Chrome profile, then shuts down its processes. It never loads backend `.env` or signs in real customers; synthetic browser file uploads go only to the local fixture API. It requires local Chrome/Edge or `CHROME_PATH`. Screenshots are in `.artifacts/`.

## Source map

- `src/app`: route shell, pages and Studio styling.
- `src/components`: navigation, sample book, workspace preview and adapted controls.
- `src/features/session`: shared client account bootstrap and private-screen gate.
- `src/features/projects`: dashboard, create/details forms and project API transport.
- `src/lib`: API transport, origin validation and UI class utilities.
- `vendor/albumo-tokens/theme.css`: the Studio copy of the shared Albumo palette and font families.
- `scripts`: transport/configuration checks and isolated browser smoke checks.

The Button/Input/class helper retain the storefront's Untitled UI attribution; see [third-party notices](./THIRD_PARTY_NOTICES.md).

## Next slice

Confirm supplier and production print specs, then validate the renderer/proof contract before cart/payment. AI assistance, HEIC, duplicate detection and retention/deletion remain future milestones. Digital collection and editing are usable now.

## Verification recorded ? 22 October 2026

Studio production build, TypeScript and lint pass. Seven foundation tests pass. The local
browser runner passes desktop/tablet/mobile layouts (1440, 768, 390, 320px), sample selection,
zoom/reset, fixture account states, 404 handling and absence of runtime errors. The storefront
integration tests (13) and direct Next production build also pass after sharing the tokens.
Real cross-origin production login remains a deployment check; no live account was used in QA.

Saved-project slice verification (22 October): both backend and Studio type checks,
Studio lint and production build pass. Eight real-PostgreSQL Studio API tests and
seven frontend foundation tests pass. Browser checks pass at 1440/768/390/320 px,
including create/retry after a committed request's response fails, reload, rename,
conflict recovery preserving typed text, archive/restore and clearing private state
on an account switch. Project detail layouts were also visually inspected. The bounded
production build peaked at a sampled 767 MiB for its Node process tree. No test server
or temporary PostgreSQL cluster is left running; test fixtures did not use the configured database.

On 23 October, after the user confirmed retaining the current database, the single
pending Studio migration was applied to Neon. Read-only verification confirmed the
migration completed and the table/constraints exist; no customer or test project
records were inserted there. The backend was rebuilt with the new project routes.

## Collection/editor verification - 23 October 2026

Both Studio migrations are applied to the same Neon database. Backend build, 13 PostgreSQL tests and 9 storage tests pass. The real private-storage upload/preview check passed using synthetic pixels removed afterward. Studio lint, types and seven foundation tests pass. Browser checks passed configured handoff, owner/guest uploads, QR isolation, automatic refresh, the 24-photo redirect, templates, autosave, undo/redo, reload and preview at 320/390/768/1440px; screenshots were inspected.

Private URL signing now respects the SDK clock correction after discovering a 5.5-hour machine clock offset. Keep host time synchronized for accurate timestamps.

Phone sharing requires a deployed HTTPS Studio address and reachable API with matching CORS. Localhost QR links are for same-machine testing only. Signing in from the private-screen gate opens a new storefront tab, preserving the selected album URL; return to Studio after login.

Final production check (23 October): the Studio production build passed under the memory watchdog, with a sampled peak of 807 MiB and at least 2138 MiB free RAM. After publishing and verifying the nine approved website assets under the CDN `website/` section, the storefront CDN-manifest release gate, all 14 integration tests, and production build passed (954 MiB peak, at least 2861 MiB free RAM). Both dev servers are available again.


## Checkout handoff

Save the design, open **Preview book**, fill every required photo slot and select **Add to cart**. Studio submits the saved revision to the same backend and redirects to the configured storefront `/cart`. The main website handles quantity, saved-design review, delivery, coupons, order creation and hosted payment. An edited project must be re-added to update its cart snapshot; an existing order always retains its purchased version. Admin Orders and Studio Albums share that attachment. A digital review is not a production proof.


## Album lifecycle

The shelf chooses Add photos, Continue design, Review album, View cart, Complete payment or View order from server-owned state. Name and occasion are secondary details. Review links open preview directly; returning from the storefront refreshes shelf state. Existing archived albums remain accessible.

More options contains Move to Trash. Trash closes invites, removes cart entries and retains albums for exactly 15 days from the first move. Restore never reopens shared links or recreates cart items. Delete permanently is an inline action in Trash, with no modal. Order-linked records and assets are retained for fulfilment; deleting a shelf album does not cancel an order.

The existing backend media worker performs expiry and retryable private-object cleanup every minute. Keep `npm run studio:worker` (or `studio:worker:prod`) continuously running in production. API checks enforce the restore deadline even when the worker is temporarily offline. Physical storage cleanup follows asynchronously and retries failures.
