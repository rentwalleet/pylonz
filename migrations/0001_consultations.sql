CREATE TABLE IF NOT EXISTS consultations (
  id TEXT PRIMARY KEY NOT NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  name TEXT NOT NULL,
  phone TEXT NOT NULL,
  business TEXT NOT NULL,
  industry TEXT NOT NULL,
  solutions TEXT NOT NULL,
  other TEXT NOT NULL DEFAULT '',
  consent_version TEXT NOT NULL,
  notification_status TEXT NOT NULL DEFAULT 'pending'
    CHECK (notification_status IN ('pending', 'sent', 'failed', 'unconfigured'))
);
CREATE INDEX IF NOT EXISTS consultations_phone_time ON consultations(phone, created_at);
CREATE INDEX IF NOT EXISTS consultations_time ON consultations(created_at);
