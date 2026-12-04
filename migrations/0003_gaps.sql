-- 0003 — Six gaps (Dec 4, 2026): monthly $6 billing + pause on non-payment,
-- founder analytics, report a listing, founder emails, refund requests.
-- The server code also runs CREATE TABLE IF NOT EXISTS on first use, so the
-- tables exist even if this migration was never applied.

-- Gap 1: one billing row per founder. The $6 a month is a per-founder
-- subscription; paid_through is the date their month runs out. No grace period.
CREATE TABLE IF NOT EXISTS monthly_billing (
  founder_key TEXT PRIMARY KEY,
  business_name_norm TEXT NOT NULL,
  plan TEXT NOT NULL DEFAULT 'regular',
  paid_through TEXT NOT NULL,
  last_payment_ref TEXT,
  updated_at TEXT NOT NULL
);

-- Gap 3: server-side counters per live listing (views, clicks, Yay/Nay, skips).
CREATE TABLE IF NOT EXISTS listing_stats (
  submission_id TEXT PRIMARY KEY,
  views INTEGER NOT NULL DEFAULT 0,
  clicks INTEGER NOT NULL DEFAULT 0,
  yay INTEGER NOT NULL DEFAULT 0,
  nay INTEGER NOT NULL DEFAULT 0,
  skips INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL
);

-- Gap 3: "What did you think of this ad?" notes, stored for the founder.
CREATE TABLE IF NOT EXISTS listing_notes (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  submission_id TEXT NOT NULL,
  note TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_listing_notes_submission
  ON listing_notes(submission_id, created_at);

-- Gap 5: visitor reports. A report NEVER removes a listing on its own.
CREATE TABLE IF NOT EXISTS listing_reports (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  submission_id TEXT,
  business_name_norm TEXT NOT NULL,
  reason TEXT NOT NULL,
  note TEXT,
  created_at TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'open'
);
CREATE INDEX IF NOT EXISTS idx_listing_reports_status
  ON listing_reports(status, created_at);

-- Gap 6: founder "you're live" emails, queued for the payment-check cron
-- (which has the Gmail connector) to send from g8tebreaker@gmail.com.
CREATE TABLE IF NOT EXISTS founder_emails (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  submission_id TEXT NOT NULL,
  founder_email TEXT NOT NULL,
  business_name TEXT NOT NULL,
  confirmation_message TEXT NOT NULL,
  next_steps_message TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending',
  created_at TEXT NOT NULL,
  sent_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_founder_emails_status
  ON founder_emails(status, created_at);

-- Gap 4 (refined by Jen): a refund request REQUIRES a reason — no refund
-- request without it, so Jen knows what went wrong and can fix it.
CREATE TABLE IF NOT EXISTS refund_requests (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  submission_id TEXT,
  business_name_norm TEXT NOT NULL,
  founder_email TEXT,
  amount_cents INTEGER,
  reason TEXT NOT NULL,
  created_at TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'open'
);
CREATE INDEX IF NOT EXISTS idx_refund_requests_status
  ON refund_requests(status, created_at);
