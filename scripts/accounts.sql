CREATE TABLE IF NOT EXISTS families (
  id TEXT PRIMARY KEY, email TEXT NOT NULL UNIQUE,
  grant_id TEXT UNIQUE, data TEXT NOT NULL DEFAULT '{}', revision INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS sessions (
  token TEXT PRIMARY KEY, family TEXT NOT NULL REFERENCES families(id), expires INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS challenges (
  email TEXT PRIMARY KEY, proof TEXT NOT NULL, created INTEGER NOT NULL, attempts INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS mail_limits (ip TEXT PRIMARY KEY, hour INTEGER NOT NULL, count INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS session_expiry ON sessions(expires);
CREATE TABLE IF NOT EXISTS plan_trials (
  family TEXT PRIMARY KEY REFERENCES families(id) ON DELETE CASCADE, started INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS family_passwords (
  family TEXT PRIMARY KEY REFERENCES families(id) ON DELETE CASCADE,
  salt TEXT NOT NULL, verifier TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS family_codes (digest TEXT PRIMARY KEY);
CREATE INDEX IF NOT EXISTS sessions_family ON sessions(family);
CREATE TABLE IF NOT EXISTS login_events (
  id TEXT PRIMARY KEY DEFAULT (lower(hex(randomblob(16)))),
  family TEXT NOT NULL REFERENCES families(id) ON DELETE CASCADE,
  session TEXT UNIQUE REFERENCES sessions(token) ON DELETE SET NULL,
  device TEXT, started INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS logins_family ON login_events(family,started);
CREATE INDEX IF NOT EXISTS logins_time ON login_events(started);

CREATE TABLE IF NOT EXISTS code_info (digest TEXT PRIMARY KEY REFERENCES family_codes(digest), tail TEXT, created INTEGER, paused INTEGER NOT NULL DEFAULT 0);
