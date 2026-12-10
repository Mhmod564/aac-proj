# AAC platform engineering instructions

Read this file, README.md, and docs/architecture/database.md before making changes.
Work within the approved phase and obtain explicit approval before advancing.
Commit and push verified phase changes exclusively to develop. Confirm the active branch first.
Preserve main and its history. Never force-push.
Before edits, identify affected files, decisions, dependencies, and risks.
Document only commands and features that have been verified.

## Session handoff

Read [docs/HANDOFF.md](docs/HANDOFF.md) before starting work.
Check the active Git branch, latest commit, and working tree against the handoff.
Continue from the latest verified implementation. Treat planned features as pending
until repository evidence and verification show they work.
Update the handoff after each completed development phase.

## Project boundaries
Keep the React, TypeScript, and Vite frontend at the project root.
Keep the Node modular monolith and its package lock under server/.
Keep browser modules independent of Prisma and server configuration.
Express controllers translate HTTP, services enforce policy and own transactions,
and repositories scope reads and writes to the authorized subject.
Use camelCase for TypeScript and Prisma fields, PascalCase for models and types,
and snake_case for PostgreSQL tables and columns.

## PostgreSQL and Prisma
PostgreSQL is authoritative. Review the Prisma model and migration SQL together.
Keep SQL-only constraints, triggers, and deferrable keys in migration history.
Use UUIDs, UTC-aware timestamps, explicit foreign keys, and deliberate deletion rules.
Use the locked Prisma CLI in server/. Never run a reset against shared data.
Use synthetic fixtures and rights-cleared assets for seeds and tests.
Keep Redis optional and restricted to revisioned public catalog data with TTLs.
Future Compose deployments must keep PostgreSQL and Redis private and migrate once.

## Ownership and privacy
A caregiver or therapist role requires a live, accepted grant for the subject and action.
Owners control grants. Administrative access to accounts does not grant access to boards.
Check authorization in the same transaction as the write, including offline replay.
Keep public vocabulary separate from private content. Never reassign an existing owner.
Store a phrase only on explicit save. Keep speech, searches, tokens, and credentials out of logs.
Do not collect communication history by default. Introduce analytics only with consent.
Retain pictogram provenance and attribution in downloaded packs.
Keep secrets outside source control, browser environment variables, and images.

## Communication and delivery
Store physical tile coordinates and preserve them across language switches.
Support Arabic and Hebrew RTL and English LTR, keyboard and touch operation,
visible focus, adjustable targets, and a non-drag board editor.
Design downloaded boards to compose, display, and speak locally with installed voices.
Protect private offline storage, clear it on logout, and preserve unresolved drafts.
Use /api/v1, explicit DTOs, bounded inputs, and centralized errors.
Read docs/architecture/authentication.md for protected routes. Keep its OpenAPI contract
in sync and run scripts/test-auth.sh on a disposable development stack for identity changes.
For AAC changes read docs/architecture/aac-services.md and keep docs/openapi/aac.json in sync.
Verify board replay, owner boundaries and grant checks with scripts/test-aac.sh on disposable PostgreSQL.
For provider work, read docs/architecture/arasaac.md. Keep reviewed candidates separate from approved releases.
Exercise asset publication and withdrawal with scripts/test-provider.sh against a disposable stack.
For frontend changes, run root lint, typecheck, build and the Playwright suite.
Use a seeded disposable stack for browser tests. See docs/HANDOFF.md for the tested setup.
Keep session flags separate from private content and keep the physical board grid LTR.
Use existing package scripts and verify commands before adding them to documentation.
Run relevant tests, lint, type checks, and phase-specific verification.
Report changed files, verification evidence, and remaining issues at each phase end.
Update these instructions when the verified workflow or architecture changes.
