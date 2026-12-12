PRAGMA foreign_keys = ON;
PRAGMA journal_mode = WAL;
CREATE TABLE IF NOT EXISTS document (
  id TEXT PRIMARY KEY,
  payload TEXT NOT NULL CHECK (json_valid(payload)),
  source BLOB NOT NULL,
  status TEXT GENERATED ALWAYS AS (json_extract(payload, '$.status')) STORED,
  created_at TEXT GENERATED ALWAYS AS (json_extract(payload, '$.createdAt')) STORED
);
CREATE INDEX IF NOT EXISTS document_queue ON document(status, created_at);
