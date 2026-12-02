-- One row per crew member. counts is a JSON object: { "safes": 12, "hidden-package": 40, ... }
CREATE TABLE IF NOT EXISTS players (
  id         TEXT PRIMARY KEY,      -- Discord user id
  name       TEXT NOT NULL,         -- Discord display name at last login
  avatar     TEXT NOT NULL,         -- Discord avatar URL
  counts     TEXT NOT NULL DEFAULT '{}',
  total      INTEGER NOT NULL DEFAULT 0,
  updated_at INTEGER NOT NULL       -- ms since epoch
);

-- Crew map pins. x/y are GTA 6 world coordinates in metres (same system as gtadb.org).
CREATE TABLE IF NOT EXISTS pins (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  category   TEXT NOT NULL,         -- tracker category id, e.g. "safes"
  x          REAL NOT NULL,
  y          REAL NOT NULL,
  note       TEXT NOT NULL DEFAULT '',
  created_by TEXT NOT NULL,         -- Discord user id
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS pins_by_creator ON pins (created_by);

-- Which crew member has found which pin.
CREATE TABLE IF NOT EXISTS pin_found (
  pin_id   INTEGER NOT NULL,
  user_id  TEXT NOT NULL,
  found_at INTEGER NOT NULL,
  PRIMARY KEY (pin_id, user_id)
);
