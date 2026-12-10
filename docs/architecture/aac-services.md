# AAC core services

The React board, editor, vocabulary browser and favorites views share a versioned Express API. PostgreSQL owns board state, publication, permissions and replay receipts. The HTTP layer validates strict Zod inputs. Subject services use the Phase 4 session transaction and lock the active grant before reading or writing resources. Every resource lookup also scopes the query to its subject. [OpenAPI](../openapi/aac.json) · [Authentication contract](authentication.md)

## Choose the subject and scope

All paths below start with `/api/v1`. Use the authenticated identity from `GET /users/me` for the owner's workspace. When acting as a delegate, use the AAC user's ID in `/subjects/{subject}`. Browser mutations require the configured origin, credentials and `X-AAC-Request: 1`. JSON input is limited to 32 KiB. Inaccessible private resources return 404. An invalid or expired session returns 401.

| Scope | Read | Mutate |
| --- | --- | --- |
| Guest under `/public` | Published categories and vocabulary, attributed pictogram metadata, available starter layouts | None |
| Owner under `/subjects/{subject}` | Boards, catalog, favorites and explicitly saved phrases | Own resources |
| Accepted caregiver or therapist with VIEW | Subject boards and supporting catalog | None |
| Accepted caregiver or therapist with EDIT | Same reads as VIEW | Board and catalog edits, including board copies |
| Administrator | Same resource and grant checks as any account | Account role alone confers no private AAC privileges |

## Communication board and editor

Create a board with title, dimensions (1–32 each), default vocabulary locale and explicit direction. List results contain metadata. Reading one board returns each tile's UUID, physical row and column, entry ID and localized entry. Coordinates start at the top left even for RTL. A locale query changes display and speech text. An unavailable word returns a null entry at its existing position. A SHA-256 `contentDigest` identifies the returned localized board view, including visible labels and image attribution. Compare this digest within the same requested locale. It does not certify a downloaded asset pack.

Guests can read `/public/starter-boards/basics` after seeding. The layout places Yes, No and Help in three fixed slots. The starter list is empty if any of those published words is unavailable. A personal copy allocates an owner, board ID and new tile IDs. Duplicating a private board similarly preserves the layout and vocabulary references. Check the current revision when updating or deleting a board. Shrinking across an occupied slot returns 409.

Submit tile edits to `POST /subjects/{subject}/boards/{id}/operations`. The six actions are `addTile`, `replaceEntry`, `removeTile`, `moveTile`, `swapTiles` and `updateBoard`. Generate the tile ID on the client for additions. Swaps use PostgreSQL's deferrable slot constraint and commit both coordinates together.

```json
{
  "operationId": "5fafd70f-6114-4726-8924-f0a5963e2869",
  "issuedAt": "2026-12-10T09:00:00.000Z",
  "baseRevision": 3,
  "action": {
    "type": "moveTile",
    "tileId": "5c08def4-e148-464a-99c4-7ddec6fba156",
    "row": 1,
    "column": 0
  }
}
```

Persist the operation UUID, timestamp and validated payload when drafting the edit. Retry the same operation on an uncertain network result. A successful submission and its exact duplicate return the same resulting revision, including after intervening edits. The service locks the board, reserves the actor/operation pair, checks the base revision, mutates the board and finalizes the receipt in one transaction. The keyed digest covers actor, subject, target and normalized input. The receipt contains no raw operation body. Every replay checks the live session and grant first.

| Result | Client behavior |
| --- | --- |
| `409 STALE_REVISION` with `error.currentRevision` | Fetch the board, retain the draft, and let the user discard or reapply it as a new operation. |
| `409 OPERATION_ID_REUSED` | Reconcile the stored draft and target before issuing a fresh edit. |
| `409 OPERATION_EXPIRED` | The 30-day retry window elapsed. Fetch the current board and request an explicit decision. |
| `409 GRID_OCCUPIED` or slot conflict | Move, remove or swap the affected tiles explicitly. |
| `400 INVALID_OPERATION_TIME` | The timestamp is over five minutes in the future. Check the device clock. |
| `401` or `404` | Refresh credentials or recheck the authorized board list. Preserve unresolved local drafts under the device policy. |

Receipts expire 31 days after issuance and successful new operations prune expired receipts in small batches. Keep the digest key stable throughout the retry horizon. Changing `AUTH_SECRET` makes old operation digests incomparable and clients must reconcile. The board API supports online display and reconnect synchronization. Saywell retains pending operations in memory per board and workspace. Navigation preserves an unresolved edit. A retry uses the same operation ID, timestamp and payload. After a stale revision the editor offers explicit reapply or discard. Local device speech and cross-tab logout cleanup are implemented. Trusted-device enrollment and durable encrypted drafts remain pending.

## Vocabulary browser

Use `/public/categories` and `/public/vocabulary` as a guest. The corresponding subject collections also include the subject's personal catalog. The server publishes only explicitly marked global entries/categories with translations. Pictogram metadata includes source, external ID, creator, rights holder, license, source URL, modification note, asset key and SHA-256. Public pictogram reads check publication in PostgreSQL before reading a revisioned Redis key. Redis failure falls back to the same PostgreSQL view.

Filter categories by `parentId=root` or a parent UUID to traverse immediate children. Parents must exist, have compatible ownership and stay fixed. Filter vocabulary by category UUID and CORE or FRINGE kind. Search `q` matches literal label substrings case-insensitively across translations. Paginated results have `items` and `nextOffset`. Default page size is 25, maximum 100. Follow the returned offset. Lists use a stable ID tie-breaker. Separate page requests can observe intervening edits.

Select `ar`, `he` or `en`. Resolution tries the requested language, then English, Arabic and Hebrew. Each localized object exposes the requested and resolved locale. Speech uses the spoken form for the selected translation, or its display label if a spoken form is missing. Missing translations yield null text. A board defaults to its stored locale. Other views default to English. Vocabulary details include all available translations and visible category memberships for the editor.

Personal word edits replace all editable fields, translations and category memberships. Include the full desired set, with at most one translation per locale. The vocabulary ID survives edits. Add or remove a public or personal word's membership in a personal category using its entries endpoint. Public curation remains a trusted data operation. Provider imports can populate the existing provenance fields and publish through the same read contracts.

### Pictogram assets

Use the pictogram ID to read its public asset descriptor. A managed release provides a same-origin PNG URL, integrity hash, license link and export credit. Render the localized tile label during loading, on a missing image, or after withdrawal. Continue paging and searching the local public vocabulary service during provider outages. The text starter has ten words and the guest Basics layout has three fixed tiles. [ARASAAC and caching contract](arasaac.md) · [OpenAPI](../openapi/aac.json)

## Phrases and favorites

Only an explicit phrase save writes sentence text. Clients compose, speak and search without creating a communication history. Send the current revision with edits and deletes. Favorite membership is unique per owner and vocabulary entry. Repeated adds return the original favorite. Reorder with a nonnegative position. Positions may tie and are ordered by ID. Repeated deletes are idempotent. Old pictogram and saved-phrase favorites keep their original target IDs.

## Verification

On an isolated development Compose stack, `sh scripts/test-aac.sh` creates a disposable database, deploys migrations, grants runtime privileges, seeds the text starter and exercises the HTTP services as `aac_app`. From the repository root after a server build, `node server/scripts/openapi-aac.mjs --check` checks contract drift. The same command without the flag regenerates the OpenAPI document.
