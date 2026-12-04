-- 0002 — Pay-first gate: confirmed Cash App payments.
-- Recorded by the payment check (Muse's 5-minute cron) through
-- POST /api/confirm-payment. The Ad Builder gate checks this table, and
-- the submit route matches a pending submission against it so a founder
-- who paid FIRST and submits SECOND goes live at submit time.
CREATE TABLE IF NOT EXISTS confirmed_payments (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  business_name TEXT NOT NULL,
  business_name_norm TEXT NOT NULL,
  amount_cents INTEGER NOT NULL,
  payment_ref TEXT NOT NULL UNIQUE,
  payment_sender TEXT,
  confirmed_at TEXT NOT NULL,
  used_by_submission_id TEXT,
  used_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_confirmed_payments_name
  ON confirmed_payments(business_name_norm, confirmed_at DESC);
CREATE INDEX IF NOT EXISTS idx_confirmed_payments_match
  ON confirmed_payments(business_name_norm, amount_cents, used_by_submission_id);
