CREATE TABLE submissions (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  director TEXT NOT NULL,
  genre TEXT NOT NULL,
  parent_id TEXT REFERENCES submissions(id) ON DELETE SET NULL,
  fingerprint TEXT NOT NULL UNIQUE,
  created_at INTEGER NOT NULL,
  hidden INTEGER NOT NULL DEFAULT 0
);
--> statement-breakpoint
CREATE INDEX visible_submissions ON submissions(hidden, created_at DESC);
--> statement-breakpoint
CREATE TABLE board_settings (id INTEGER PRIMARY KEY CHECK(id=1), is_open INTEGER NOT NULL DEFAULT 1);
--> statement-breakpoint
INSERT INTO board_settings (id, is_open) VALUES (1,1);
--> statement-breakpoint
CREATE TABLE submission_limits (visitor TEXT NOT NULL, slot INTEGER NOT NULL, count INTEGER NOT NULL, PRIMARY KEY(visitor,slot));
