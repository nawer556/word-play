CREATE TABLE IF NOT EXISTS rank_runs (
 id TEXT PRIMARY KEY, name TEXT NOT NULL, mode TEXT NOT NULL, minutes INTEGER NOT NULL,
 deck TEXT NOT NULL, started INTEGER NOT NULL, expires INTEGER NOT NULL,
 checkpoint TEXT, checkpoint_count INTEGER, checkpoint_at INTEGER,
 phase TEXT NOT NULL DEFAULT 'playing', speed10 INTEGER, accuracy INTEGER
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS rank_runs_expiry ON rank_runs(expires);
