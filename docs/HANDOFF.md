# AAC Communication Platform handoff

Phase 7 delivers the Saywell React frontend on `develop` from published commit `d36e55d405c0adc74a954ec73407d9d93db3054d`. Guests can compose with the three-slot starter board. Owners can edit boards and explicitly save phrases. The published catalog contains ten text entries. ARASAAC release approval is still pending. See Section 9 for frontend verification and the next session's starting point. [Frontend](../src/App.tsx) · [Provider decisions](architecture/arasaac.md)

## 1. Project overview

The platform is a multilingual augmentative and alternative communication (AAC) tool
for children and adults who communicate through pictograms, text, and speech. It is
intended to keep frequently used words in consistent physical positions, support
authorized caregiver and therapist help, and allow basic communication offline.

| Area | Stack and role |
| --- | --- |
| Browser | React 19, TypeScript 6, and Vite 8 at the repository root |
| Server | Node 24, Express 5, TypeScript, Zod configuration validation, Helmet, and Pino in the `server/` modular monolith |
| Data | PostgreSQL 17 in Compose, Prisma 7.10.1 with the `pg` adapter, and reviewed foundation, identity, AAC services and provider asset migrations |
| Cache | Redis 7.4 in Compose through ioredis, optional at runtime and reserved for revisioned public catalog reads |
| Delivery and tests | Docker Compose, Vite development serving, Nginx production serving, Vitest/Supertest, and SQL checks for PGlite and standalone PostgreSQL |

The root and server have independent npm lockfiles. Browser code stays independent of
Prisma and server configuration. Protected HTTP routes call services that enforce policy in PostgreSQL transactions. Private queries include the authorized subject. [Engineering instructions](../AGENTS.md) · [Database design](architecture/database.md)

## 2. Development status

| Phase or workstream | Status and evidence |
| --- | --- |
| Initial repository setup | Complete as a baseline. The React/Vite starter, server schema tooling, and architecture notes are in history. |
| Phase 2 · Database foundation | Complete in `eb42a29`. The Prisma model, SQL migration, and six PGlite integrity tests exist. All six tests passed during this handoff. |
| Phase 3 · Infrastructure | Implemented in `b025da1`. Local checks passed in the first handoff. The 10 December 2026 closeout passed both live Compose configurations, PostgreSQL migration and concurrency, Redis outage and recovery, repeatable seeding, and backend integration. The verified fixes were published in `cb956c2`. |
| Phase 4 · Identity and access | Implemented and verified. Eleven versioned operations cover registration, login, refresh, logout, recovery, current user, grant lifecycle, and scoped board metadata. See the Phase 4 results in Section 9. |
| Phase 5 · AAC core services | Verified. Boards, transactional tile edits and swaps, idempotent replay, multilingual catalog, saved phrases and ordered favorites have live PostgreSQL HTTP coverage. |
| Phase 6 · Provider and public cache | Verified. Curator search and lookup, transactional staging, hash-pinned releases, local PNG delivery, credits and publication-aware public reads. All ten reviewed candidates remain unpublished. |
| Phase 7 · React frontend | Saywell implements communication, vocabulary, speech keyboard, accounts, personal boards, a non-drag board editor, favorites, shared workspaces and settings. |

The README links to the database guidance and authentication contract. See Section 9 for live evidence. [README](../README.md)

## 3. Existing implementation

- **Frontend.** React 19, TypeScript 6, Vite 8, Tailwind CSS and Lucide React. The hash router supports direct links and browser history. The ten-word catalog and three-slot starter come from the versioned API. Six original illustrated home collections link to stable vocabulary IDs. Local image descriptors supply credits for future approved images. The app retains unsaved sentences and board-operation drafts in memory. [App shell](../src/App.tsx) · [Feature modules](../src/features) · [API client](../src/core/api.ts)
- **Backend.** Express serves `GET /health/live` and `GET /health/ready`. Readiness
  depends on PostgreSQL and drain state, and reports Redis separately. The DB probe checks
  all four successful migrations in the Prisma ledger and the board and session tables.
  Responses carry an opaque request ID and `Cache-Control: no-store`. The request log
  records method, status, duration, and ID. The app implements centralized 404/500
  responses and graceful shutdown. The `/api/v1/auth` and `/api/v1/users` modules implement
  cookie sessions, account recovery, grant management, and scoped board access. [API contract](openapi/auth.json) · [React integration](architecture/authentication.md) · [App](../server/src/app.ts) · [Health routes](../server/src/modules/health/routes.ts) · [Startup](../server/src/main.ts)
- **AAC API.** Guest routes serve the published catalog and a fixed Basics layout when seeded. Subject routes manage board lifecycle, tile operations and personal vocabulary. Phrases and favorites are owner-only. Locale changes preserve physical positions. The service guide covers payloads, access levels, fallback, synchronization and conflict handling. [AAC service contract](architecture/aac-services.md) · [OpenAPI](openapi/aac.json)
- **Provider and storage.** The trusted operator CLI uses the official ARASAAC v1 metadata API and static PNG host. A forward migration adds bounded image bytes, integrity, target and approval state. Publication and withdrawal use the existing vocabulary and pictogram IDs. The public descriptor supplies image references and export credits. [Provider guide](architecture/arasaac.md) · [Migration](../server/prisma/migrations/20261210000300_provider_assets/migration.sql)
- **PostgreSQL and Prisma.** The foundation models accounts, profiles, preferences, roles,
  grants, boards and tiles, categories and memberships, localized vocabulary, pictograms
  and provenance, phrases, favorites, and mutation receipts. The migration adds SQL-only
  rules for ownership compatibility and immutability, board bounds and deferrable tile
  positions, grant eligibility and transitions, provider identity, preference ranges,
  and single-target favorites. Review schema and SQL together. Prisma generates its
  client under the ignored `server/generated/prisma/` directory. [Prisma model](../server/prisma/schema.prisma) · [Migration](../server/prisma/migrations/20261209000100_aac_foundation/migration.sql) · [ERD](architecture/erd.md)
- **Seed.** A transactional script uses stable IDs to add the public, text-only
  **Basics** category and ten entries in Arabic, Hebrew and English. The original guest board still places Yes, No and Help in its three fixed slots.
  The script handles duplicate rows and checks for private ID collisions. Compose startup
  has no seed step. Two live runs on the disposable development database preserved
  the rows, identifiers, memberships, and translations. [Seed](../server/prisma/seed.mjs)
- **Redis.** The cache wrapper keys entries by kind, revision, locale, and ID in a public
  namespace, applies a configurable TTL (default 900 seconds), and falls back to the
  caller's primary loader on disabled cache, misses, invalid values, or connection failure.
  It supports explicit invalidation. Public vocabulary pages, word details and pictogram metadata check PostgreSQL publication before cache access. Keys include locale and dependency versions. Searches and personalized responses stay outside Redis. The Compose config lives
  in a root-owned directory readable by the Redis service so container restarts can
  regenerate it. [Cache adapter](../server/src/infrastructure/cache.ts)
- **Docker.** The base Compose file defines frontend, backend, PostgreSQL, and Redis.
  Only the frontend port is published, on loopback (default 5173). PostgreSQL and Redis
  share an internal network with the backend. PostgreSQL uses a named volume. Redis
  requires a password and is configured as an evictable, non-persistent cache. The
  production override selects the built frontend served by Nginx and the backend image
  built with production dependencies. Development and production frontends proxy health
  and API paths. Nginx resolves the backend through Docker DNS at request time so the
  static app can start before the backend is available. [Compose](../compose.yaml) · [Production override](../compose.production.yaml) · [Nginx](../deploy/frontend.conf)
- **Database roles and startup.** PostgreSQL initialization creates separate
  `aac_migrate` and `aac_app` roles. Both backend image targets invoke the startup
  script, which runs the locked Prisma deploy command with the migration role, applies
  runtime grants, unsets the migration URL for the application process, then starts
  Express using the runtime role. The current Compose configuration gives that URL to
  the backend container at startup. A dedicated migrate-once deployment step remains
  a production requirement. [Role initialization](../deploy/postgres/10-roles.sh) · [Backend startup](../server/scripts/start.sh) · [Runtime grants](../server/scripts/grant-runtime.mjs)

## 4. Git status and delivery rules

- Before Phase 4, GitHub `develop` was fast-forwarded to `cb956c2` and its SHA verified.
  This includes the handoff at `ded9911` and the Phase 3 closeout.
- Earlier commits are `eb42a29` (Phase 2 schema and integrity checks), `d8d17e1` (initial
  engineering docs and schema tooling), and `6a6fcb7` (React/Vite baseline, also local `main`).
- Recheck the branch, commit, and worktree at the start of every session.
- Work on `develop` only. Keep `main` and its history untouched. Never force-push.
  Phase 5 was published at `2efbc10` and Phase 6 at `d36e55d`. Local HEAD and GitHub matched the full Phase 6 SHA before Phase 7 began, with a clean worktree. Use `git log -1 --oneline -- src/features/Editor.tsx` to locate the frontend delivery and compare the branch tip with GitHub. Phase 8 requires explicit approval. [Engineering instructions](../AGENTS.md)

## 5. Figma and approved visual direction

Use the Figma project as the React UI reference. The project brief reports that it contains
initial AAC screens, reusable components, and newly generated vector illustrations. Some
illustrations still need to be placed in category cards and the visual refinements are
unfinished. The Phase 7 Figma read hit the connector seat limit. The home illustration, six category illustrations and Saywell mark are original project artwork based on the approved written direction. Visual matching against individual Figma frames remains unverified. [AAC Figma design](https://www.figma.com/design/wQjCuEmL6Xgx0EpmKoUoG6)

- Use large, rounded pastel category cards in soft pink, yellow, blue, green, lavender,
  and peach. Use friendly, colorful pictograms and a professional style for both
  children and adults. The category presentation draws on [Assistive Cards](https://assistivecards.com/).
- Prioritize tablets and adapt to mobile. Keep navigation simple, touch targets large,
  and keyboard focus visible. Use original illustrations for the category artwork.
- Use appropriately licensed AAC pictograms. Before distribution, verify the applicable
  terms, including offline redistribution. Retain the provider, creator, rights holder,
  license, source link and other required credits, modification information, and asset
  integrity metadata where applicable. Include attribution in downloaded packs.

## 6. AAC product requirements

- **Boards and catalog.** Display tappable and keyboard-operable tiles with localized
  labels and optional pictograms. Group vocabulary into browsable categories. Preserve
  physical, zero-based positions from the top-left across language and direction changes.
  Provide board editing with an alternative to drag and drop.
- **Composition and favorites.** Let users select tiles to build, view, edit, clear, and
  speak a sentence. Use the localized spoken form when provided. Saving a phrase requires
  an explicit action. The favorites API adds and orders vocabulary by stable entry ID. Existing pictogram and saved-phrase targets remain readable.
- **Languages and accessibility.** Support Arabic and Hebrew RTL and English LTR. Keep UI
  locale, board vocabulary locale, speech locale, and board direction independently
  meaningful. Preserve spelling and diacritics and disclose translation fallback. Support
  keyboard and touch, visible focus, accessible control names, adjustable targets and text
  and symbol sizes, and high contrast.
- **Offline communication.** A complete downloaded board must allow local tile selection,
  sentence composition, display, and speech using available installed voices. Stage and
  verify the manifest, asset hashes, translations, references, and attribution before
  switching packs. Retain the previous complete pack on failure. The initial private
  download scope is the owner's trusted device. Use encrypted storage behind device
  unlock, clear private state and speech buffers across tabs at logout, and resolve
  unsynced drafts explicitly. Agree on the unlock method and offline duration before
  enabling private downloads. [Offline and ownership design](architecture/database.md#offline-snapshots-and-synchronization)

## 7. Voice requirements

Offer four voice categories named **Man**, **Woman**, **Boy**, and **Girl**. Provide
speech language selection for Arabic, Hebrew, and English, a voice preview with a sample
utterance, and controls for rate, pitch, and volume. Preview and sentence playback should
use the selected available voice and settings. Actual voices, their language and category
coverage, supported controls, and whether they work offline depend on the TTS provider
and device. Show unavailable categories or languages clearly and disclose any fallback.
Keep text communication usable when speech is unavailable.

`UserPreference` includes speech locale, rate, pitch and volume. The current UI keeps these selections in memory. Settings lists the local device voices matching the speech language. The browser API supplies no reliable age or gender metadata, so all four category choices display as unavailable with this provider. Preview and speech use only local voices. Device coverage and audible output require testing on the intended hardware. [Browser speech adapter](../src/core/speech.ts)

## 8. Remaining work and dependencies

| Area | Open work or finding |
| --- | --- |
| Existing WSL stack | The pre-existing `aacproj` Redis container was in a restart loop at the end of Phase 3 verification. The fixes were tested in separate Compose projects. The existing stack was outside the test scope, and applying the verified Redis configuration there awaits approval. |
| Deployment | Plan the single migration step and secrets injection for a deployed environment. Verify backup and restore, network exposure, and proxy logging before hosting private AAC APIs. Nginx access logging is disabled. Verify upstream proxy privacy before deployment. |
| Identity and authorization | Public registration excludes ADMIN. Trusted administrator provisioning and assisted recovery after loss of both factors need an operational process. |
| AAC app and catalog | Review the original frontend artwork against the Figma frames when access becomes available. Obtain the product owner's decision on intended use and rights before enabling any real asset release. The reviewed file hashes and attribution format are in the provider guide. |
| Speech and offline | Test installed voices on target hardware and obtain reliable provider category metadata. Agree on a trusted-device unlock policy and maximum offline duration before implementing encrypted packs, durable draft reconciliation and synchronization. |

## 9. Phase verification

### Phase 3 infrastructure

Live verification passed on 10 December 2026 using Ubuntu 24.04 under WSL, Docker Engine
29.1.3, Compose 2.40.3, Node 24.24.0, PostgreSQL 17.12, Redis 7.4.12, Prisma 7.10.1, and
Nginx 1.30.6. The default WSL account lacked Docker socket access. Verification used the
WSL root account with permission, temporary credentials, separate development and production
projects, and disposable databases. The successful rerun kept WSL active and staged the
source in `/var/tmp` after a `/tmp` bind source became invalid across a WSL restart.

| Check | Observed result |
| --- | --- |
| Development and production Compose | Fresh builds and startup passed for both variants. Only the frontend port was published on loopback. The data network was internal. Vite served the starter and Nginx served the compiled app and its JavaScript bundle. |
| Live backend integration | Through both proxies, liveness was 200, migrated readiness was 200, and an unknown `/api/v1` route returned the expected JSON 404 with its request ID. Stopping PostgreSQL made readiness return 503 while liveness stayed 200. Restarting PostgreSQL restored readiness without a backend restart. |
| Runtime and migration roles | Both live backend processes used `aac_app` and had the migration URL removed from their process environment. The runtime role had board DML and the intended ledger column access, and lacked schema or database creation and ledger update privileges. `aac_migrate` owned the ledger, which had one successful foundation migration. |
| PostgreSQL deploy, parity, and races | The first deploy applied the foundation, the second found nothing pending, and status was up to date. Nine live PostgreSQL tests passed, including ledger checksum and parity for 53 constraints, 49 indexes, 29 triggers, and five functions. Contending board edits rejected the stale revision and competing operation reservations stored one receipt. The disposable test database was removed. |
| Starter seed | Two runs produced one public category, three public text-only entries, three memberships, and three labels per entry. The category also had all three translations. The second run preserved IDs, memberships, and values. |
| Redis | Anonymous reads required authentication. The drill passed for read-through hits, explicit invalidation, TTL expiry, fallback with Redis stopped, and cache recovery after restart. Readiness stayed at 200 with PostgreSQL ready, and the backend container was retained. |
| Production proxy recovery | Nginx started and served the compiled app while the backend was stopped. The health proxy returned 502 during the outage and recovered after the backend started, without replacing or restarting Nginx. |

The initial live run exposed three defects. The PostgreSQL catalog parity test now discards
its connection after changing its session search path. Redis now regenerates its config in
a dedicated directory on restart. Nginx now resolves the backend using Docker DNS when
proxying a request. Targeted ESLint and Git whitespace checks passed for the changes.
The disposable Compose projects, volumes, and temporary files were removed.
[PostgreSQL test](../server/tests/postgres.test.mjs) · [Compose](../compose.yaml) · [Nginx](../deploy/frontend.conf)

### Phase 4 authentication and authorization

Both migrations deployed to fresh PostgreSQL in Ubuntu WSL. A second deploy found
nothing pending. The nine live schema and concurrency checks passed, including parity
for 66 constraints, 62 indexes, 29 triggers, and five functions. The foundation migration
and the existing owner and grant relationships were preserved.

The Phase 4 suite passed two cryptographic unit tests and seven HTTP integration tests
against real PostgreSQL as `aac_app`. Coverage includes invalid credentials, CSRF and
CORS, concurrent refresh reuse, independent sessions, logout, absolute expiry, one-time
password recovery, throttling, and owner, caregiver, therapist, and administrator boundaries.
The packaged API passed login, refresh, and replay revocation through the frontend proxy
with Redis stopped. Production Nginx returned 401 for an anonymous private endpoint and
200 for readiness. Lint, frontend and server builds, server type checking, schema
validation and formatting, four existing HTTP tests, and six PGlite tests also passed.

Use the browser contract for credential handling, offline recovery codes, and cross-tab
refresh coordination. Phase 4 supplied the text vocabulary used by the Phase 5 starter.
[React and security contract](architecture/authentication.md) · [OpenAPI](openapi/auth.json)

### Phase 5 core services

Verification used an isolated Ubuntu WSL development Compose project, real PostgreSQL, fresh databases, the `aac_app` runtime role and synthetic fixtures.

| Check | Observed result |
| --- | --- |
| AAC HTTP integration and units | Six PostgreSQL HTTP cases and three unit cases passed with Redis online. All nine passed again with Redis stopped. Coverage includes simultaneous edits and duplicate submissions, rollback after a failed tile edit, stale revisions, swaps, scope checks, grant expiry/revocation and replay, multilingual fallback, publication withdrawal, phrases and favorites. |
| Migration and legacy data | All three migrations deployed. The second deploy had no pending work. All ten live database checks passed, including a populated Phase 4 upgrade preserving legacy favorites and checking publication defaults and ownership constraints. Three ledger checksums matched. Schema parity covered 72 constraints, 67 indexes, 31 triggers and seven functions. |
| Authentication and infrastructure regressions | All nine auth cases passed. The Redis hit, expiry, invalidation, outage and recovery drill passed. The packaged frontend proxy served the seeded Hebrew board while Redis was stopped. |
| Local checks | Workspace lint, frontend and backend builds, backend type checking, Prisma validation and formatting, six PGlite cases and four HTTP health/configuration cases passed. Both OpenAPI documents validated. All 32 AAC methods and paths matched the mounted routers, and the generated contract reproduced exactly. |

An intermediate run exposed a driver deprecation warning when Prisma read multiple related collections concurrently on a transaction connection. The catalog now batches pictograms separately. Both final AAC runs completed without that warning. The Phase 5 migration adds publication, category hierarchy, vocabulary kind and ordered vocabulary favorites. There are no dependency or Compose changes. [Migration](../server/prisma/migrations/20261210000200_aac_services/migration.sql) · [HTTP tests](../server/tests/aac.postgres.test.mjs)

### Phase 6 provider integration and public caching

The official versioned search and ID lookup endpoints responded live. All ten reviewed IDs returned English, Arabic and Hebrew keywords. The adapter validated the PNG bytes and their SHA-256 values in memory. The candidate review identified a bottle and glass for drinking water, separate from search results depicting plant watering or a running tap. The repository contains the review fingerprints, original text vocabulary and synthetic test fixtures. [Provider terms and candidate list](architecture/arasaac.md)

| Check | Observed result |
| --- | --- |
| Provider and release | Four adapter/PNG unit tests and four live PostgreSQL integration tests passed with Redis ready. All eight passed again with Redis stopped. Coverage included malformed content, rate limiting, timeout, rollback, concurrent staging, missing translations, integrity, the empty release list, runtime role restrictions, withdrawal and private data boundaries. |
| Public caching | Repeated guest page, detail and pictogram reads hit Redis. Publication, translation, category membership visibility and asset withdrawal changes took effect on subsequent reads. The same packaged service served the ten-word list and three-slot board through Redis outage and recovery. |
| Database | Four migrations deployed, repeat deploy had nothing pending, and all eleven live checks passed. Catalog parity covered 78 constraints, 69 indexes, 31 triggers and seven functions. A populated Phase 5 upgrade preserved full board, tile, favorite and receipt rows. |
| Regressions and packaging | All nine authentication cases passed. All nine Phase 5 cases passed with Redis ready and again with Redis stopped. Four HTTP/config cases and six PGlite cases passed. Development and production Compose builds reached healthy status. Production Nginx served the catalog and rejected an anonymous private read. |
| Tooling and contracts | Workspace lint, frontend and backend builds, backend type checking, Prisma validation/formatting and both OpenAPI specifications passed. All 34 AAC operations matched Express. The 32 Phase 5 operations and all prior AAC schema definitions matched the Phase 5 specification. |

Verification used disposable WSL stacks and databases. Only generated test pixels entered the import and release tests. No live artwork has been imported into a deployment or published by this phase.

### Phase 7 React frontend

The Phase 7 baseline was the clean, synchronized Phase 6 SHA in Section 4. Work stayed on `develop`. No database migration, seed vocabulary change or external image release was required.

| Area | Verified implementation |
| --- | --- |
| Guest communication | Home links six illustrated collections to live vocabulary. The Basics board composes Yes, No and Help in three fixed positions. Sentence display, undo, remove last, clear and local speech operate on memory. The browser supports nested categories, search, CORE/FRINGE filters, pagination, disclosed translation fallback and text during image failure. |
| Personal workspace | Registration generates a 32-byte recovery code and requires offline-save acknowledgement. Login, neutral password reset, refresh, expiry and cross-tab logout use secure cookies. The keyboard supports explicit phrase saves. Home shows recent saves from the current session or a sample of previously saved phrases. The phrases API orders by ID and supplies no creation timestamp. Favorites support membership and ordering. |
| Board editing and delegate access | Create, copy the starter, duplicate, rename, resize and delete boards. Add, replace, remove, move and swap tiles without dragging. Uncertain operations retain their exact request. Stale edits reload the layout and require a decision. A new `GET /api/v1/users/{subject}/board-access` read uses the existing authorization query to expose VIEW or EDIT. Delegates open an owner-supplied workspace by ID. Phrases and favorites use the owner's own workspace. |
| Language, speech and accessibility | Separate EN/AR/HE interface, vocabulary and speech selections. RTL page direction preserves physical grid columns. Settings cover contrast, tile, pictogram and text sizes. Four voice-category cards, installed local voices, preview, rate, pitch and volume are available in Settings. Category availability depends on provider metadata. |
| Privacy | Tokens stay in HttpOnly cookies. Web Locks serialize refresh across tabs. A lost refresh response requires interactive sign-in. Browsers without Web Locks require sign-in when their access cookie expires. Only boolean lock/re-authentication flags can enter browser storage. Sentence contents, recovery codes, private settings and drafts stay in memory. The development and production proxy outage checks returned 502 and omitted a synthetic vocabulary search term from their logs. |

On 10 December 2026 the final headless Chrome run passed **10 of 10** Playwright scenarios through the production Nginx frontend on an isolated WSL Compose stack with real PostgreSQL and Redis. Tests exercised desktop, tablet and phone layouts, keyboard navigation, RTL physical positions, publication and translation fallbacks, explicit saves, cookie refresh, password reset, logout, revoked grants, VIEW/EDIT differences, revision conflicts and idempotent replay. Injected browser fixtures covered a missing image, failed HTTP responses, an uncertain refresh delivery and voice metadata. WCAG A/AA axe scans reported zero violations on the desktop and tablet dashboard, RTL board and high-contrast settings. Screen-reader sessions with AAC users, physical-device audibility and target-device voice inventories still require evaluation. [Browser scenarios](../tests/frontend/app.spec.ts)

Both TypeScript projects, root lint, the frontend production build, server type checking, four HTTP/config tests, nine authentication checks and nine AAC checks passed. The two nine-case suites used disposable PostgreSQL databases. The AAC OpenAPI generator matched the checked-in contract. All local schema references resolved in the 12-operation identity and 34-operation AAC documents. [Authentication contract](openapi/auth.json) · [AAC contract](openapi/aac.json)

**Repeat the browser checks.** From the repository root, prepare credentials with `node scripts/setup-env.mjs`. In the WSL shell, choose a fresh Compose project and the test origin. The suite creates synthetic accounts and boards.

```sh
export COMPOSE_PROJECT_NAME=aacui_$(date +%s)
export FRONTEND_PORT=5187 APP_ORIGIN=http://localhost:5187
docker compose -f compose.yaml -f compose.production.yaml up -d --build --wait
docker compose -f compose.yaml -f compose.production.yaml exec -T backend node prisma/seed.mjs
```

In Windows PowerShell, use Node 24 and an installed Chrome. Keep WSL running for the duration of the test.

```powershell
npm.cmd ci
npm.cmd run lint
npm.cmd run typecheck
npm.cmd run build
$env:AAC_UI_COMPOSE = '1'
$env:PLAYWRIGHT_CHANNEL = 'chrome'
npm.cmd run test:ui
```

Afterward, in the original WSL shell, `docker compose -f compose.yaml -f compose.production.yaml down --volumes` removes the disposable test project's data. Day-to-day development uses the local startup steps in the README. [Run Saywell locally](../README.md#run-saywell-locally)

### Where the next session resumes

Verify local and remote `develop` and read the Phase 7 evidence above. Exercise the guest Basics board using the local startup instructions in the README. Confirm target devices, unlock policy, maximum offline duration, and retention rules with the product owner before designing private offline packs. Keep the ARASAAC release list empty until intended use and specific hashes receive rights clearance. Await explicit Phase 8 approval. [Local startup](../README.md#run-saywell-locally) · [Offline ownership design](architecture/database.md) · [ARASAAC rights](architecture/arasaac.md)

## 10. Verified commands

The earlier local checks used Node 24.18.0 and npm 11.16.0 on Windows. Live Compose and
service checks used the Ubuntu WSL environment documented in Section 9. Use Node 24 and
the repo's own locks.

| Directory | Command | Handoff result |
| --- | --- | --- |
| Root and `server/` separately | `npm ci --offline --no-audit --no-fund` | Passed in temporary copies of both packages using a populated npm cache. A clean host needs registry access or an equivalent cache. |
| Root | `npm run dev` and `npm run preview` | The Vite entry points from both scripts returned HTTP 200 and served the app root on loopback. |
| Root | `npm run lint` and `npm run build` | Passed. The build runs frontend TypeScript project checks and Vite. |
| `server/` | `npm run build` and `npm run typecheck` | Passed. Both generate the locked Prisma client. |
| `server/` | `npm test` | Passed 4 Vitest/Supertest cases covering HTTP health, log redaction, config bounds, and disabled-cache fallback. |
| `server/` | `npm run schema:validate` and `npm run schema:check-format` | Passed with the locked Prisma CLI. |
| `server/` | `npm run schema:test` | Passed 6 cases in PGlite. It applies the checked-in migration there without DB credentials. |
| Root | `node scripts/setup-env.mjs` | Creates local secrets and upgrades a legacy file with the missing authentication key. |
| Root in a Docker Compose shell | `docker compose config --quiet` | Development configuration passed static validation. |
| Root in a Docker Compose shell | `docker compose -f compose.yaml -f compose.production.yaml config --quiet` | Merged production configuration passed static validation. |
| Isolated WSL Compose project | `docker compose --progress plain up -d --build --wait --wait-timeout 120` | Development images built and all services reached healthy status. |
| Isolated WSL Compose project | `docker compose -f compose.yaml -f compose.production.yaml --progress plain up -d --build --wait --wait-timeout 120` | Production images built and all services reached healthy status. |
| Isolated WSL development project | `sh scripts/test-postgres.sh` | Four migrations, repeat deploy and status, ledger checksums, catalog parity, populated upgrades and concurrency. All eleven live cases passed. |
| Isolated WSL development project | `docker compose exec -T backend node prisma/seed.mjs` | Passed twice with identical database results. |
| Isolated WSL development project | `sh scripts/test-auth.sh` | All four migrations applied. Two unit and seven real-PostgreSQL HTTP tests passed. The script uses a fresh disposable database. |
| Isolated WSL development project | `sh scripts/test-aac.sh` | Three units and six live AAC HTTP tests passed, both with and without Redis. Creates and drops its own database. |
| Root, after a server build | `node server/scripts/openapi-aac.mjs --check` | Generated AAC contract matched the checked-in file. |
| Isolated WSL development project | `sh scripts/test-provider.sh ready` and `sh scripts/test-provider.sh unavailable` | Eight tests in each mode. Run the first with Redis ready and the second with Redis stopped. Restore Redis afterwards. Both create and drop a disposable database. |
| Root, after a server build | `node server/scripts/arasaac.mjs search en water` and `node server/scripts/arasaac.mjs lookup he 2349` | Live read-only curator probes succeeded. No database needed. |
| Isolated WSL development project | `sh scripts/test-redis.sh` | Cache hits, expiry, invalidation, outage fallback, and recovery passed. |

The locked `prisma migrate deploy` and `prisma migrate status` invocations passed
against a disposable PostgreSQL database in the checked-in integration script. The
standalone suite uses a disposable `aac_phase3_test_<number>` database that the script
creates and drops. Use both infrastructure drills on a disposable development stack.
[Backend startup](../server/scripts/start.sh) · [PostgreSQL checks](../scripts/test-postgres.sh) · [Redis drill](../scripts/test-redis.sh)

## 11. Important architectural and security decisions

- PostgreSQL owns durable state. Use UUIDs, UTC-aware timestamps, explicit foreign
  keys, and deliberate deletion rules. Keep custom SQL in migration history and
  preserve it when changing the Prisma model. Deploy the SQL migrations to preserve
  these rules. Apply a forward migration for repairs and never reset shared data.
- Public catalog rows use a null owner. Private rows can reference public or same-owner
  records. Public rows can reference only public records. Ownership is immutable. The
  AAC service checks publication and actor permissions before reads. Private downloads still depend on the device policy.
- Only the owner controls grants. An enabled caregiver or therapist role requires a live,
  accepted grant for the subject and operation. VIEW allows board and supporting catalog
  reads. EDIT adds subject board and private catalog edits. Delegates have no grant,
  phrase, favorite, preference, or private-download access. Account administration
  confers no board access. Recheck authorization in the transaction that writes or
  replays an operation.
- Redis is disposable and PostgreSQL backs public cache misses. Exclude identity, grants,
  private or personalized data, revisions as authoritative state, and offline storage
  from Redis. Keep secrets out of source control, browser settings, images, and logs.
  Keep speech, searches, tokens, credentials, and communication history out of logs.
  Collect no communication history by default and introduce analytics only with consent.
- Offline replay uses stable operation UUIDs, actor and subject scope, expected revisions,
  and keyed request digests. Apply the authorized edit, increment the revision, and
  finalize its receipt in one transaction. Keep stale drafts for explicit reapply or
  discard, and reject expired operations. The server accepts operations for 30 days and retains receipts for 31 days from issuance. Private device unlock and retention policy remain open. [Ownership and synchronization](architecture/database.md) · [Engineering instructions](../AGENTS.md)
