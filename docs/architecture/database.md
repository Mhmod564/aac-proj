# Phase 2 database design

Phase 4 adds a separate identity migration and implements protected board metadata and
grant operations. Phase 5 adds publication, category hierarchy, vocabulary kind and ordered vocabulary favorites.
The current API implements board replay and online catalog editing. This document also records the foundation and planned device synchronization design. [AAC services](aac-services.md)
[Authentication architecture](authentication.md)

## Data boundary

PostgreSQL owns durable state. Prisma describes the relational model. The reviewed SQL
migration also carries checks, immutable ownership, and transaction constraints.
The existing React app stays at the root. The server package contains schema tooling.
Redis is optional for public catalog reads. It has no role in identity,
authorization, revisions, conflict handling, or offline storage.

A User is an account identifier. Profile and preference records are optional 1:1 rows.
An account can hold multiple UserRole assignments. Login identities, password hashes,
refresh families, recovery, and account provisioning belong to Phase 4. A User row
alone cannot authenticate anyone. Profiles require only a display name.
No communication event log, sentence history, diagnostic field, or analytics identifier
is part of this migration. Phrases exist only for text the owner explicitly saves.

## Ownership and permissions

| Actor | Read | Write |
|---|---|---|
| Public catalog reader | Published global categories, vocabulary, translations and pictograms | None |
| Owner | Own boards, personal vocabulary, phrases, favorites, profile, preferences and grants | Manage own resources, invite or revoke delegates |
| Caregiver or therapist with VIEW | Subject's boards and catalog content used to support communication | None |
| Caregiver or therapist with EDIT | Same board and catalog scope as VIEW | Edit subject-owned boards, categories, vocabulary and their private symbols |
| Administrator | Account administration and public catalog management | Administer accounts and the public catalog through separately authorized operations |

Delegate roles confer no access by themselves. Owners issue a grant to a known account
with an assigned caregiver or therapist role. Only that account may accept it. A grant
is usable only after acceptance, before expiry, and before revocation. At most one
unrevoked invitation or relationship exists per subject/delegate pair. Revoke or close
an expired grant before reinviting. Revoke and reissue when changing the role or scope.
Neither delegate level permits grant management, private offline downloads, analytics,
phrase/favorite access or modification of account and personal preferences.
Guardianship and substitute decision-making need a separate authority model.
The initial private offline enrollment is for an AAC owner's trusted device only.

A null catalog owner identifies global content. Phase 5 additionally requires publication and translated content for public reads. Private references may target public content or
content belonging to the same owner. Public content may reference public content only.
A board and a phrase always have one owner. Board coordinates and category memberships
belong to their parent. SQL enforces ownership compatibility for references and forbids
ownership transfer. Copy an entry under a new identifier for deliberate reuse.
Category and vocabulary labels have one translation per entry and locale (ar, he, en).
Keep original spelling and diacritics. Store a spoken form when it differs from the label.
Search and translation fallback must disclose the selected language. Separate UI locale,
board vocabulary locale, and speech locale. Treat the board direction as an explicit editor
choice. Coordinates count from the physical top-left regardless of document direction.

The AAC service enforces the actor checks above. The schema is not a login system
or a database policy for untrusted clients. Clients must never receive DB credentials.
For writes, lock the grant and recheck actor, role, acceptance, expiry, revocation, and
subject in the transaction that mutates data. Apply ownership filters before returning
reads or snapshots. Never treat a client-supplied owner or scope as proof of access.

## Offline snapshots and synchronization

1. Download only authorized data and eligible assets. Stage and verify the image manifest,
   translations, provenance and references before atomically selecting a complete pack.
   Preserve the prior complete pack if the download or storage allocation fails.
2. A snapshot identifies its board revision and dependency versions. Compute a package
   digest over board state, referenced vocabulary, translations and assets in a consistent
   database snapshot. A vocabulary edit can change the package digest without moving a tile.
3. Use a stable client operation UUID, actor, subject, target, base revision, operation
   kind and canonical payload on replay. Store a keyed request digest in MutationReceipt;
   never store the payload or spoken sentence there. Retain the digest key through the
   retry horizon. Recheck authorization even before returning a previous success.
4. In one transaction reserve the actor/operation pair, compare the request digest on
   duplicates, and lock or conditionally update the board at the expected revision.
   On success write the edit, increment the revision once and finalize the receipt.
   Roll back both on failure. A duplicate identical request returns the original result;
   a reused ID with different subject or data is rejected. Handle a concurrent reservation
   by waiting for the unique constraint, then rereading the committed result.
5. A stale revision returns a conflict and the current revision. Keep the local draft
   and offer an explicit reapply/discard choice. Unique tile positions may be deferred
   for swaps in one transaction. Remove or reposition out-of-bounds tiles before shrinking.
   Phrase and preference edits also compare revisions. Favorites use idempotent membership.
   Catalog editing by delegates is online-only for the MVP.
6. Refresh the authorized board list and manifests on reconnect to detect deletions and
   revoked grants. Use full re-download for a changed package in the MVP. Local selection,
   composition, text display and available local speech need no server call.
7. Keep private data encrypted behind a device unlock. On logout discard private records,
   keys, query state and speech buffers across tabs after addressing unsynced edits.
   Losing network access cannot instantly revoke an offline copy. Agree the unlock method
   and maximum offline duration before enabling private downloads. Keep public boards available.
8. The board operations retry horizon is 30 days. Retain receipts beyond that horizon with a safety
   margin. Reject expired operations before applying them, and require a fresh snapshot
   and explicit reconciliation when a device exceeds the horizon. Never automatically submit
   an expired draft as a new operation. Set final retention with the device policy.

## Later extensions

Add authentication and rotation tables in a separate migration after the identity design.
Add purpose-specific consent and bounded aggregates only after retention, withdrawal,
and representative authority are defined. More locales can extend the enum through
a migration. Server-side board sharing across owners, custom media upload, realtime editing, device enrollment, and change feeds are future additions.
Keep provider identity and license metadata on pictograms from the first import.
Public catalog curation must verify redistribution rights before publishing assets.
Phase 6 adds one bounded PNG table with an integrity check, a unique vocabulary target and a publication timestamp. The runtime role has read access under a row security policy requiring an approved asset and its linked, published public word. A trusted curator transaction manages the bytes and release state. Public vocabulary and image metadata use revisioned Redis projections. Asset hosting uses the existing PostgreSQL backup boundary. Production deployment and private offline packs remain pending. [Provider architecture](arasaac.md) · [Asset migration](../../server/prisma/migrations/20261210000300_provider_assets/migration.sql)
