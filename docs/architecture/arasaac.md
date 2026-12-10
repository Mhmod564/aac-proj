# ARASAAC pictograms and catalog publication

## Rights decision recorded before asset imports

The official ARASAAC terms link to Creative Commons Attribution–NonCommercial–ShareAlike 4.0 International. The symbols are by Sergio Palao for ARASAAC, owned by the Government of Aragón. The intended use under review is noncommercial AAC communication, including redistribution in attributed offline packs. The platform's business model, deployment and offline distribution have not received product-owner clearance. The checked-in release list is empty. The text starter ships without ARASAAC artwork. [Official pictogram terms](https://arasaac.org/terms-of-use) · [CC BY-NC-SA 4.0](https://creativecommons.org/licenses/by-nc-sa/4.0/)

Noncommercial sharing or adaptation requires credit, a link to the material and license, and an indication of changes. Preserve supplied notices and prior change information. Distribute adaptations under the applicable ShareAlike terms. Additional legal or technical restrictions must respect recipients' licensed freedoms. Commercial products and publications require separate written permission from the rights holder. A product-owner decision cannot grant those rights. ARASAAC also requires its logo on public-space signage. [ARASAAC terms](https://arasaac.org/terms-of-use) · [License text](https://creativecommons.org/licenses/by-nc-sa/4.0/legalcode.en)

Use a visible credit such as **Pictogram by Sergio Palao for ARASAAC, © Government of Aragón. CC BY-NC-SA 4.0. Original artwork, unmodified.** Link ARASAAC to the item's provider page and the license to its deed. Retain the same information with the source URL, provider ID, change note and SHA-256 in an offline credits manifest. Show accessible credits from the board and exported pack. Record any actual modifications. These credits imply no official endorsement.

Before release, record the intended use, the rights basis, the selected meaning and visual review, the provider and vocabulary IDs and the reviewed SHA-256. Obtain the product owner's approval for that deployment. For a paid, sponsored or otherwise unclear use, resolve the rights with the owner first. Seeds, search results and successful downloads do not constitute approval.

## Provider contract verified on 10 December 2026

The trusted curator client calls `GET https://api.arasaac.org/v1/pictograms/{locale}/search/{term}` for candidate search and `GET https://api.arasaac.org/v1/pictograms/{locale}/{id}` for lookup. Search returned an array and lookup returned one object with numeric `_id` and `keywords[].keyword`. The adapter uses the locale-specific collection, preserves provider labels and ignores unrelated fields. A 404 lookup or absent keywords yields an empty translation set. A failed request aborts staging. Searches are for public curation terms only. User communication and browser searches stay on the local API. [Official v1 specification](https://github.com/Arasaac/public-api/blob/main/config/openapi_v1.yml) · [Provider controller](https://github.com/Arasaac/public-api/blob/main/src/api/v1/controllers/pictograms.ts)

Images use `https://static.arasaac.org/pictograms/{id}/{id}_300.png`. Both HTTPS origins are fixed. The adapter accepts three locales and positive numeric IDs, rejects redirects, sends no credentials, and applies a five-second deadline per request including the body. Search accepts up to 64 characters, reads up to 2 MiB and returns at most 25 candidates. Lookup reads up to 128 KiB. Candidate screening excludes flagged sexual or violent content. The operator receives a distinct rate-limit outcome and bounded Retry-After guidance. Following a timeout or temporary outage, retry the same operation later. No background downloads run.

The supported PNG profile matches the reviewed static originals. Import checks image MIME type, signature, chunk order and CRC, palette, dimensions up to 300×300, and bounded raster inflation. Images are capped at 512 KiB. Unrecognized encodings require a fresh review. Provider response links and caller-supplied URLs are never fetched.

## Starter review

All ten candidate IDs were checked visually and against English, Arabic and Hebrew lookup responses. The table records SHA-256 over the original provider bytes. These content fingerprints document the review. The release list requires a separate approval entry. The ten project-authored words can be seeded as text independently of artwork. The existing three-slot Basics board retains its original identities and coordinates. Water uses the drinking-water image. Other search matches depict running a tap or watering plants. Family depicts one household grouping and can be assessed for individual users during personalization.

| Word | Provider ID | Visual checked | Reviewed SHA-256 |
| --- | --- | --- | --- |
| Yes | [5584](https://arasaac.org/pictograms/en/5584) | Green check mark | `4162271bb89fb427e3b283a7ee78f2bef6cedc7e136bea4f97fb3486578883e7` |
| No | [5526](https://arasaac.org/pictograms/en/5526) | Red cross | `b1e7a6e65b4bc89c6ed1e13696de56419a969972fd5ac539d5433a75e34fa32e` |
| Help | [32648](https://arasaac.org/pictograms/en/32648) | One person helping another stand | `282786bdfc66294ecc034af96ec538cf37f658e46ae9999537ae4e8b6e51ab9b` |
| Eat | [2349](https://arasaac.org/pictograms/en/2349) | Spoon approaching a mouth | `867279f6e69805e04171bc0694368cb8839fc4d2310c35f63d70ed0f027dc54a` |
| Drink | [6061](https://arasaac.org/pictograms/en/6061) | Cup brought to the mouth | `1cbb932ba9abb572d3f4b49c2e53b0574968e9867f6116ea2b49cffc64dc4154` |
| Water | [2248](https://arasaac.org/pictograms/en/2248) | Bottle of drinking water and a glass | `d3f1047503e02f3356af2da7ef95bdc0445658080500886cf6912cacabbe6ae1` |
| Happy | [35533](https://arasaac.org/pictograms/en/35533) | Smiling face | `17c99146ea2c5a59c21abd0d831a7188024c5660b6ef272a0190a26c48dbf8d8` |
| Sad | [2606](https://arasaac.org/pictograms/en/2606) | Frowning face | `da00dec27bd53f8f5f1805579e9b8c89363cff79433a1ef0027eb12355687891` |
| Home | [6964](https://arasaac.org/pictograms/en/6964) | House with a door and window | `70729a77c528e95688dd68e69c5a503bcd2ff525dd73cef28941ed45866286a3` |
| Family | [2392](https://arasaac.org/pictograms/en/2392) | One family grouping | `ed7ea6d7bb963dac98baf5b1da951a0b44cb44226681074e3f45d99188dbc5d0` |

## Staging and release

The standalone curator CLI accepts `search <locale> <term>`, `lookup <locale> <providerId>`, and the trusted `stage`, `publish` or `withdraw` operations with one reviewed starter provider ID. Run the built server package. Database operations need the curator connection via `MIGRATION_DATABASE_URL`. The HTTP process runs as `aac_app` and has no import endpoint. Only stage third-party bytes where the intended staging use has been cleared. No real provider assets were staged during Phase 6.

Staging first fetches all applicable metadata and validates the image. In one PostgreSQL transaction it locks the seeded public word, reuses the global provider identity, reconciles the actual translations, and stores the bounded PNG and its SHA-256. The asset table binds a single candidate to a word. A failed transaction leaves no partial asset. Repeating the same import preserves IDs. A changed image hash or conflicting target requires separate review. Staging leaves the public word text-only until release.

A release must match the version-controlled approval's provider ID, vocabulary ID, original SHA-256 and decision reference. The transaction links the image and approves its bytes together. Withdrawal clears the approval and unlinks the image. Also remove a withdrawn release decision from the manifest before further curation. PostgreSQL row security checks the linked word's publication and translations. The runtime role can read released bytes and has no asset-table write privileges. Storing small originals in one bounded PostgreSQL table keeps bytes and metadata atomic and includes them in the same backup.

## Frontend and cache contract

Keep the Phase 5 board and vocabulary responses. When a tile has a pictogram ID, request `GET /api/v1/public/pictograms/{id}/asset?locale=he` for its descriptor. It includes the existing metadata and adds `imageUrl`, `licenseUrl` and a printable `attribution`. Approved provider images have a same-origin `/api/v1/public/pictograms/{id}/image` reference. A legacy symbol can have metadata with a null image reference. The PNG endpoint returns `image/png` with `Cache-Control: no-store`. A missing or withdrawn asset returns 404. During loading, on a failed image read, or when a word has no picture, keep the label, accessible name and physical grid position. For a future authorized export, verify the bytes against the descriptor hash and include its credits. A connected withdrawal cannot recall an already exported copy.

Guest vocabulary lists retain the existing `limit`, `offset`, `nextOffset`, search and category filters. Missing labels use the Phase 5 disclosed locale fallback. Only the public catalog uses Redis. PostgreSQL first determines page membership and publication within a repeatable-read snapshot. A revision fingerprint covers the visible word, translations, picture, asset approval and, for details, visible category memberships. Cache keys also distinguish locale and projection. Search strings never appear in keys. Publication changes make older keys unreachable immediately on subsequent snapshots and TTL evicts them. Cache outages use the same database loader. Authentication, grants, subjects, personal boards and private search results bypass this cache. [AAC contract](aac-services.md) · [OpenAPI](../openapi/aac.json)
