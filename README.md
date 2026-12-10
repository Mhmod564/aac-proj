# AAC Communication Platform

This project is building a multilingual communication board for people who communicate
with pictograms, text, and speech. The multilingual Saywell React application lives at the repository root. Phase 2 provides the PostgreSQL data model and its verification suite.
Phase 3 added the Compose stack and Phase 4 added versioned authentication and resource access.
Phase 5 adds board and tile editing, multilingual catalog services, explicitly saved phrases, and ordered favorites.
Phase 6 adds a reviewed ten-word text catalog, an ARASAAC curator adapter, approved image delivery and public vocabulary caching. Asset publication awaits rights clearance for the intended use. [Provider integration and licensing](docs/architecture/arasaac.md)

Saywell includes a guest communication board, a vocabulary browser, speech keyboard, personal boards, an accessible board editor and shared workspaces. [AAC services and React contract](docs/architecture/aac-services.md) · [AAC OpenAPI](docs/openapi/aac.json). [Authentication and React contract](docs/architecture/authentication.md) · [Current handoff](docs/HANDOFF.md)

## Database design

A board belongs to one person and contains tiles at fixed physical coordinates. Tiles
reference vocabulary entries with Arabic, Hebrew, and English translations and optional
pictograms. A grant links an AAC user to a caregiver or therapist role assignment.
The database enforces structural ownership. The protected board API checks the authenticated
actor and live grant within its database transaction.

- [Schema](server/prisma/schema.prisma) and [initial migration](server/prisma/migrations/20261209000100_aac_foundation/migration.sql)
- [Ownership, privacy and offline synchronization](docs/architecture/database.md)
- [Entity relationships and SQL constraints](docs/architecture/erd.md)
- [Engineering and branch guidelines](AGENTS.md)

## Run the database checks

Use Node 24 and npm. The server tooling has a separate lockfile. In `server/`, install
the locked development dependencies with `npm ci`, then run:

```sh
npm run schema:validate
npm run schema:check-format
npm run schema:test
```

The tests apply the checked-in SQL to a new in-memory PGlite database and exercise the
constraints with synthetic records. These checks do not require database credentials.
Use the migration SQL when provisioning PostgreSQL in the infrastructure phase.
Prisma schema push alone omits the custom constraints and triggers. The standalone PostgreSQL, concurrency, authentication and AAC business service checks run on a disposable
Compose stack. See the verified commands in the handoff.

## Run Saywell locally

From the repository root, use Node 24 and a running Docker Engine with Compose. The setup script creates local credentials in the ignored `.env` file. Seed once on a new development database so guests can see the ten published words and three Basics tiles.

```sh
node scripts/setup-env.mjs
docker compose up -d --build --wait
docker compose exec -T backend node prisma/seed.mjs
```

Open [Saywell on localhost](http://localhost:5173). Use the same hostname and port as `APP_ORIGIN` for sign-in. Register to create personal boards and save phrases. Keep the generated recovery code offline. Open Settings to select separate interface, vocabulary and speech languages.

## Frontend

The root `package.json` provides `npm run dev`, `npm run lint`, `npm run build`, and
`npm run preview`. Install its dependencies separately with `npm ci`. The production
build runs TypeScript project checks and writes the Vite bundle to `dist/`.
