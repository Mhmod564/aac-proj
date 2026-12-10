BEGIN;
CREATE TABLE login_identities (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE ON UPDATE CASCADE,
  username VARCHAR(64) NOT NULL UNIQUE CHECK (username ~ '^[a-z0-9_]{3,64}$'),
  password_hash TEXT NOT NULL,
  recovery_digest CHAR(64) NOT NULL
);
CREATE TABLE auth_sessions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE ON UPDATE CASCADE,
  expires_at TIMESTAMPTZ(3) NOT NULL,
  revoked_at TIMESTAMPTZ(3)
);
CREATE INDEX auth_sessions_user_id_idx ON auth_sessions(user_id);
CREATE INDEX auth_sessions_expires_at_idx ON auth_sessions(expires_at);
CREATE TABLE refresh_tokens (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id UUID NOT NULL REFERENCES auth_sessions(id) ON DELETE CASCADE ON UPDATE CASCADE,
  digest CHAR(64) NOT NULL UNIQUE,
  consumed_at TIMESTAMPTZ(3)
);
CREATE INDEX refresh_tokens_session_id_idx ON refresh_tokens(session_id);
CREATE UNIQUE INDEX one_current_refresh ON refresh_tokens(session_id) WHERE consumed_at IS NULL;
CREATE TABLE auth_rate_limits (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  bucket CHAR(64) NOT NULL UNIQUE,
  hits INTEGER NOT NULL CHECK (hits > 0),
  expires_at TIMESTAMPTZ(3) NOT NULL
);
CREATE INDEX auth_rate_limits_expires_at_idx ON auth_rate_limits(expires_at);
COMMIT;
