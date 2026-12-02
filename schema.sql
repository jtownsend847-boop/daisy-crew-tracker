-- One row per crew member. counts is a JSON object: { "safes": 12, "hidden-package": 40, ... }
CREATE TABLE IF NOT EXISTS players (
  id         TEXT PRIMARY KEY,      -- Discord user id
  name       TEXT NOT NULL,         -- Discord display name at last login
  avatar     TEXT NOT NULL,         -- Discord avatar URL
  counts     TEXT NOT NULL DEFAULT '{}',
  total      INTEGER NOT NULL DEFAULT 0,
  updated_at INTEGER NOT NULL       -- ms since epoch
);
