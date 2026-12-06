CREATE TABLE typing_bests (
  mode TEXT NOT NULL,
  name TEXT NOT NULL,
  speed10 INTEGER NOT NULL,
  accuracy INTEGER NOT NULL,
  PRIMARY KEY (mode, name)
);
--> statement-breakpoint
CREATE INDEX typing_rank ON typing_bests (mode, speed10 DESC, accuracy DESC, name);
