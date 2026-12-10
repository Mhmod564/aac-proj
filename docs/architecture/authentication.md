# Authentication and resource access

The API uses a normalized username and password. Public registration supports AAC users,
caregivers, and speech-language therapists. Assign administrator roles through trusted
account operations. Registration always creates a new account. Existing user IDs and
ownership remain independent of the new login identities. [OpenAPI contract](../openapi/auth.json)

## React integration

Use HTTPS and the exact configured `APP_ORIGIN`, including its port. HTTP loopback is
supported for local development. Use `credentials: 'include'`, JSON bodies, and the
header `X-AAC-Request: 1` on every mutation, including refresh and logout. The browser
supplies the Origin header. Keep secrets out of URLs, JavaScript storage, service-worker
caches, and telemetry.

1. At registration, generate 32 random bytes with Web Crypto and encode them as unpadded
   base64url. Ask the user to save the recovery code offline. Submit it with the
   username, password (15 to 128 characters), and role. Registration returns an empty
   204 for both successful creation and a duplicate username. Login is a separate step.
2. Login sets two host-only, Secure, HttpOnly, SameSite=Strict cookies. The response
   body contains no tokens. Read the signed-in ID and active roles at `GET /api/v1/users/me`.
   Access JWTs expire after five minutes. The session has a seven-day absolute deadline
   that applies to every refresh credential in its family.
3. Serialize refresh across tabs, for example with the Web Locks API. On access expiry,
   refresh once before retrying a safe operation. A repeated request using a consumed
   refresh token revokes its family, including the replacement. If a refresh response
   is lost or refresh fails with 401, prompt for login. Independent sessions survive.
4. For a forgotten password, submit the offline recovery code, username, new password,
   and a freshly generated replacement code. Unknown accounts and incorrect codes
   receive the same empty 204 as a successful reset. Success changes both credentials
   and revokes all sessions in one transaction. Confirm login before discarding the old
   offline copy. Losing both factors requires a separate proof-of-ownership process.
5. At logout, resolve unsynced drafts, revoke the session online, and clear private
   device state across tabs. An offline client can lock locally and confirm revocation
   on reconnect. The React shell remains accessible to guests. Phase 5 serves the guest Basics layout from explicitly published seed vocabulary.

The shared-workspace screen accepts the subject and invitation IDs supplied out of band. `GET /api/v1/users/{subject}/board-access` returns the effective VIEW or EDIT level from the existing live grant check. An owner receives EDIT. A missing, expired or revoked grant returns 404. The UI rechecks on focus, periodically while open, and after denied resource requests. Every private service request still enforces its own authorization. The API has no grant directory or administrator console.

## Backend policy

Access JWTs use JOSE with a pinned algorithm, issuer, audience, token type, issuance
time, and expiry. Protected operations lock and check the live PostgreSQL session.
Board access checks the owner or the subject's accepted, unexpired, unrevoked grant
and both enabled role assignments. Only EDIT permits a delegate to rename a board.
Writes scope the board to the subject and compare its revision. The rename endpoint is online-only. Use the Phase 5 board operations endpoint for replayable edits. Only owners invite or
revoke. Only the named delegate can accept. Share the returned invitation ID with
that delegate out of band. Administrative account privileges confer no board access.

Node's native Argon2id uses 19 MiB, two passes, one lane, and an independent 16-byte
salt. Unknown-user login performs a dummy derivation. Recovery and refresh credentials
use 256 bits of randomness. PostgreSQL stores their SHA-256 digests. Rotation locks the
session before consuming a token. Consumed digests enable reuse detection through family
expiry. Expired sessions are pruned in bounded batches at login.
[OWASP password storage guidance](https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html)

PostgreSQL stores ten-minute rate windows under keyed digests. Limits are 120 auth
requests per socket peer, 12 registrations per peer, 12 logins per username, and five
resets per username per window. Password derivations are bounded per process. Clients
behind a proxy share its peer budget. The backend ignores untrusted forwarded addresses.
Redis is outside the authentication and permission paths.

## Operations

Use Node 24.7 or newer in the Node 24 series. Supply every backend replica with the
same independently generated 32-byte hexadecimal `AUTH_SECRET`. For local Compose,
`node scripts/setup-env.mjs` creates credentials or adds the missing signing secret to
the ignored environment file. Use the deployment secret store for hosted credentials.
Set `APP_ORIGIN` to the HTTPS frontend URL. Replacing the key invalidates access JWTs
and changes limiter fingerprints. Revoke sessions as well when responding to key compromise.

Pino records request ID, method, status, and duration. Error responses carry an opaque
code and request ID. Production Nginx access logging is disabled. Configure the same
privacy boundary on external ingress. The React client implements account, recovery and grant workflows. Device unlock, encrypted private storage and assisted account recovery remain future work.
