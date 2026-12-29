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

Studio imports the business, album and gallery API types from `@/contracts`. When a shared contract changes, copy its `../packages/<name>/index.d.ts` into `src/contracts/<name>/` and commit the updated declaration with the Studio changes. The deployment only has access to this repository.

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
- Customer entry uses the existing API session and CSRF cookies. Signed-out users sign in on the storefront and return through its restricted `/studio/return` bridge to their original Studio selection or saved album. No tokens are transferred in URLs or browser storage.
- Public-origin validation, no-index metadata/headers and a local fixture browser runner.
- Account-backed album dashboard with active/archived shelves and pagination.
- `/new`: save a name and occasion; creation retries reuse the same request key after a lost response.
- `/projects/:id`: load, rename, change occasion, archive and restore a saved draft. Stale saves return a conflict; the form keeps typed changes while loading the current revision.
- Shared account bootstrap for navigation/private screens. Changing accounts remounts private screens so the previous account's project state is cleared.

The additive Studio project migration and API are in the sibling backend; see [backend/STUDIO.md](../backend/STUDIO.md) for rollout and the exact API. **The migration is applied to the existing Neon database**, as authorized on 23 October. Start/restart the updated backend to serve the new routes. An unavailable database shows a recoverable error, never a pretend saved state.

The customer flow is **Design Now** (opens a new browser tab) -> session/CSRF and
product verification loader -> album-name dialog -> photo-upload dialog -> design
choice -> existing manual editor. AI is disabled with a Coming Soon badge. Album
details are secondary; uploads show previews and readiness badges without filenames
or sizes. Next stays unavailable while local uploads are unresolved or the server's
ready-photo minimum is unmet. Ready photos never trigger automatic navigation.

Private photo previews keep their decoded image when status responses only renew
the signed access URL. Lazy images refresh before expiry; failures retry the latest
authorized URL, and actual object/version changes still replace the image. No
public image cache or longer signed URL lifetime is introduced. Photo status checks
run every 3 seconds while uploads/processes are active, every 15 seconds when idle,
and every 30 seconds after an error. Hidden/offline tabs and non-photo setup steps
pause polling; returning or reconnecting refreshes immediately. Upload batches
refresh the library once at completion. The focused browser runner records signed
URL rotation, idle/hidden polling and image download counts in
`.artifacts/preview-network.json`.

The same dialog stays mounted between steps, animates content height from layout
measurements, and respects reduced motion. `/start?album=:id` safely resumes an
acknowledged album after refresh or sign-in; `/projects/:id/photos` opens the upload
flow for saved albums. The upload dialog includes an optional **Collect from friends**
QR panel with copy-link, PNG download and link closure. Opening it preserves active
uploads; hiding and reopening it preserves the invitation. Friends' ready photos
appear through the same collection refresh, with contributor badges beneath the
photo rather than over it. Owner setup and guest collection dialogs use the real
Albumo logo and shared controls. Guests see their own processed photo thumbnails;
the capability API does not expose other contributors' photos or originals.
Advanced photo management remains at
`/projects/:id/photos?view=library`. Friends use `/collect/:inviteId#secret`, an
upload-only page with no account session/library access. Twenty pages need 24 ready
photos, with 26 recommended. Owner readiness updates every three seconds.

Start `npm.cmd run studio:worker` from the backend in a separate terminal. It is required to turn uploaded originals into READY photos and previews. Album photo uploads support JPEG, PNG, WebP, and single-image HEIC/HEIF. The worker converts HEIC/HEIF to full-resolution JPEG for print and WebP for the editor. The worker and API share the existing private R2 storage and database.

Photos, Design, Preview and Cart are shown as a compact progress indicator. The editor centres the book above a horizontal page strip and editing tools; photo position and album specifications expand on demand. Preview hides editing controls and uses the full workspace. **Review & continue** opens the same branded modal used by setup, with quality checks, explicit design approval, optional print details and **Add to cart**. Returning to the preview keeps the selected page.

The editor page strip loads photo artwork only for visible/nearby thumbnails and retains visited thumbnails for the current album. Thumbnails use the same signature-stable private image component as the canvas. Preview hides and disables the library while preserving its decoded images. Editor processing refreshes stop their four-second cadence when the API reports no active uploads, returning to the five-minute URL renewal; refreshes skip hidden/offline tabs. Private responses remain `private, no-store` with no persistent photo cache. Run `npm run test:previews:browser` for the 100-page network regression; `.artifacts/studio-preview-network.json` records request counts without private URLs.

The sidebar stays on the panel chosen by the user. Selecting a photo, text box or element changes only the contextual toolbar above the book. Text can also be edited from its toolbar or by double-clicking it, without navigating away from the current panel. Photo tools include crop/zoom, position, layers, page layout, margins and full-page placement; element tools include position, opacity, flip and layers. Page tools support single/multiple photo layouts and locks. Layout and margin changes use the existing undo/autosave flow, and removed placements leave originals in the photo library.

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

Both Studio migrations are applied to the same Neon database. Backend build, 13 PostgreSQL tests and 9 storage tests pass. The real private-storage upload/preview check passed using synthetic pixels removed afterward. Studio lint, types and seven foundation tests pass. Browser checks cover configured handoff, owner/guest uploads, QR isolation, readiness refresh, explicit manual design, templates, autosave, undo/redo, reload and responsive preview. Run `npm run test:onboarding:browser` for the focused customer flow; screenshots are saved in `.artifacts/onboarding-*.png`. This runner uses local fixtures without customer data or real provider writes.

Private URL signing now respects the SDK clock correction after discovering a 5.5-hour machine clock offset. Keep host time synchronized for accurate timestamps.

Phone sharing requires a deployed HTTPS Studio address and reachable API with matching CORS. Localhost QR links are for same-machine testing only. The customer entry gate signs in through the storefront and returns automatically to the selected Studio album. Other account links can still open the storefront separately.

Final production check (23 October): the Studio production build passed under the memory watchdog, with a sampled peak of 807 MiB and at least 2138 MiB free RAM. After publishing and verifying the nine approved website assets under the CDN `website/` section, the storefront CDN-manifest release gate, all 14 integration tests, and production build passed (954 MiB peak, at least 2861 MiB free RAM). Both dev servers are available again.


## Checkout handoff

Open **Preview book** (pending changes are saved first), fill every required photo slot, then choose **Review & continue**. Check the saved design, explicitly approve it and select **Add to cart**. The dialog shows **Opening your cart** during the handoff and stays recoverable if the request fails. Studio submits the saved revision to the same backend and redirects to the configured storefront `/cart`. The main website handles quantity, saved-design review, delivery, coupons, order creation and hosted payment. An edited project must be re-added to update its cart snapshot; an existing order always retains its purchased version. Admin Orders and Studio Albums share that attachment. A digital review is not a production proof.


## Album lifecycle

The shelf chooses Add photos, Continue design, Review album, View cart, Complete payment or View order from server-owned state. Name and occasion are secondary details. Review links open preview directly; returning from the storefront refreshes shelf state. Existing archived albums remain accessible.

More options contains Move to Trash. Trash closes invites, removes cart entries and retains albums for exactly 15 days from the first move. Restore never reopens shared links or recreates cart items. Delete permanently is an inline action in Trash, with no modal. Order-linked records and assets are retained for fulfilment; deleting a shelf album does not cancel an order.

The existing backend media worker performs expiry and retryable private-object cleanup every minute. Keep `npm run studio:worker` (or `studio:worker:prod`) continuously running in production. API checks enforce the restore deadline even when the worker is temporarily offline. Physical storage cleanup follows asynchronously and retries failures.


## Drag controls

Drag photo and element tiles directly onto the page; photos drop into photo frames. On touch screens, hold a tile briefly before dragging; swipe normally to scroll the library. Objects move and resize inside the current page margins, including rotated objects. Double-click a photo or use Crop > Drag photo to reposition it inside its frame. Arrow keys nudge selected objects; Shift increases the step. Position, crop, opacity and margin controls include sliders alongside numeric fields. Each completed drag is one undo step and autosaves after release. Escape cancels an active object drag.

Run `npm run test:gestures:browser` for fixture-only Chrome checks of photo drops, element placement, margin constraints, frame resizing, crop panning, slider updates, undo and deferred autosave.

The customer editor progress steps open from the compact Design/Preview control beside the album details in the header, keeping the canvas free of a separate timeline row.


## Layout and font library

The top Page layout control uses visual cards with the common landscape sample, photo-count filtering and selected states. The spread rail uses larger, clearly selected thumbnail buttons. Object position, layers, crop and margin controls live in the top toolbar; the sidebar focuses on content.

Text and captions include 18 additional families: Lora, Merriweather, Playfair Display, Cormorant Garamond, EB Garamond, Libre Baskerville, Montserrat, Poppins, Open Sans, Raleway, Nunito, Quicksand, Oswald, Bebas Neue, Caveat, Dancing Script, Pacifico and Great Vibes. Fontsource WOFF2 assets are self-hosted and load when used. Their original license files, package versions, source URLs and hashes are preserved in `../packages/studio-design/fonts`. See [Fontsource self-hosting documentation](https://fontsource.org/docs/getting-started/install).

Run `node ../packages/studio-design/sync-studio-design.mjs --check` to verify rendering, geometry, font assets and page appearance stay identical across Studio, storefront, API and admin. Admin printing waits for every used album font and original photo to load. Deploy the backend font validation with the updated clients; no database migration is required.


## Text style presets

The Text tab includes 24 editable font combinations across Travel, Wedding, Family, Baby, Celebrations and Everyday, with category filtering and search. Each composition uses the existing self-hosted fonts and ordinary text boxes, so its words, font, colour and placement remain editable and printable. Adding a composition is one undo step; locked pages and the 20-box page limit apply to the entire addition. Caption settings are collapsible, and font, size and alignment use accessible styled dropdowns with font previews.

Run `npm run test:text:browser` for fixture-only Chrome checks of dropdown saves, categories, search, independent text editing, undo/redo, preview and 390/320px layouts. Preset geometry and capacity checks also run with `npm test`.


Customer preview keeps album options and plain-language photo notices in the collapsible Album details & review section. The final popup asks only for design consent; it does not show print specifications or photo reports. Review loading is shared across preview and consent, so reopening the popup does not issue another review request. Editing the saved design requires fresh approval before cart. Run `npm run test:approval:browser` for fixture-only desktop/mobile consent, saved-version and cart-handoff checks.
### Studio recovery, media, and print jobs

- The editor keeps recovery drafts on the current device for up to 48 hours. A draft belongs to one signed-in account and album. Studio asks before applying a draft over a newer saved revision.
- The customer editor requests photo metadata separately from the design. It signs visible media in batches. New uploads use a 320 px library thumbnail, a 1600 px canvas preview, and an original for print. Older uploads keep their existing previews.
- My Albums and direct Preview can load private data on the server after Studio establishes its short-lived, read-only session. The browser still uses the existing API session for approval, editing, and checkout. Deploy the Studio and API changes together.
- Apply backend Prisma migrations before enabling print packages. Run the media and print services as supervised backend processes. The example systemd units live in `backend/deploy`. Use `pnpm studio:worker:prod --health` from the backend to check the media heartbeat, queue, and recent failures.
- Admin print packages include the approved order snapshot, printer dimensions, and full-resolution customer artwork. Set the cover and spine dimensions on the printer profile, then approve the order against that profile. The admin can request a package, monitor it, and download the archive when it is ready.

