CREATE TABLE leads (
  id TEXT PRIMARY KEY NOT NULL,
  kind TEXT NOT NULL,
  created_at TEXT NOT NULL,
  payload TEXT NOT NULL
);
--> statement-breakpoint
CREATE INDEX leads_created_at_idx ON leads (created_at DESC);
--> statement-breakpoint
CREATE TABLE rate_windows (
  client TEXT NOT NULL,
  window INTEGER NOT NULL,
  attempts INTEGER NOT NULL,
  PRIMARY KEY (client, window)
);
