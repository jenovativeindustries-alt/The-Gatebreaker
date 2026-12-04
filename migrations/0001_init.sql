-- Gatebreaker auto-publish backend — D1 schema (free).
-- A founder's ad is stored PENDING on submit and only becomes LIVE after
-- its Cash App payment is confirmed. Nothing goes live without a payment.
-- Apply with: wrangler d1 migrations apply gatebreaker --local
-- (and --remote once Cloudflare is connected). The server code also runs
-- CREATE TABLE IF NOT EXISTS on first use, so the tables exist even if the
-- migration was never applied.

CREATE TABLE IF NOT EXISTS submissions (
  id TEXT PRIMARY KEY,
  founder_key TEXT NOT NULL,
  founder_email TEXT,
  business_name TEXT NOT NULL,
  business_name_norm TEXT NOT NULL,
  product TEXT NOT NULL,
  link TEXT,
  image_url TEXT,
  ai_image TEXT,
  headline TEXT NOT NULL,
  ad_line TEXT NOT NULL,
  layout TEXT,
  prompt TEXT,
  longer INTEGER NOT NULL DEFAULT 0,
  tag TEXT NOT NULL DEFAULT 'Tools',
  fundraiser_platform TEXT,
  fundraiser_link TEXT,
  fundraiser_line TEXT,
  fundraiser_goal TEXT,
  fundraiser_purpose TEXT,
  donate INTEGER NOT NULL DEFAULT 0,
  donate_amount_cents INTEGER NOT NULL DEFAULT 0,
  plan TEXT NOT NULL,
  expected_amount_cents INTEGER NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending',
  payment_ref TEXT,
  payment_sender TEXT,
  submitted_at TEXT NOT NULL,
  published_at TEXT
);

CREATE INDEX IF NOT EXISTS idx_submissions_status ON submissions(status);
CREATE INDEX IF NOT EXISTS idx_submissions_match
  ON submissions(business_name_norm, expected_amount_cents, status);
CREATE INDEX IF NOT EXISTS idx_submissions_founder ON submissions(founder_key, status);

-- Payments that arrived but matched no pending submission. Never published;
-- flagged here so Jen / Muse can review them by hand.
CREATE TABLE IF NOT EXISTS unmatched_payments (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  business_name TEXT NOT NULL,
  business_name_norm TEXT NOT NULL,
  amount_cents INTEGER NOT NULL,
  payment_ref TEXT,
  payment_sender TEXT,
  received_at TEXT NOT NULL,
  reason TEXT NOT NULL DEFAULT 'no-match'
);
