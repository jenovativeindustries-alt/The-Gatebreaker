import { env } from "cloudflare:workers";

import type { Listing } from "~/data/listings";

// Auto-publish backend — server-only D1 access. This module imports
// `cloudflare:workers`, so it must only ever be loaded on the server: API
// routes import it directly (they never reach the browser), and the homepage
// loader reaches it through a dynamic import inside a server function.
// The client bundle never sees it.

export const FOUNDING_PRICE_CENTS = 1900; // $19 once, first 200 — for life, no monthly fee ever
export const REGULAR_PRICE_CENTS = 600; // $6 a month, after the 200
export const REGULAR_ADMITTANCE_CENTS = 1600; // $16 one-time admittance fee, then $6 a month
export const FOUNDING_LIMIT = 200;

export type D1DatabaseLike = {
  prepare: (sql: string) => {
    bind: (...args: unknown[]) => {
      run: () => Promise<{ success: boolean; meta?: unknown }>;
      first: <T = Record<string, unknown>>() => Promise<T | null>;
      all: <T = Record<string, unknown>>() => Promise<{ results?: T[] }>;
    };
    run: () => Promise<{ success: boolean; meta?: unknown }>;
    first: <T = Record<string, unknown>>() => Promise<T | null>;
    all: <T = Record<string, unknown>>() => Promise<{ results?: T[] }>;
  };
  exec: (sql: string) => Promise<unknown>;
};

export function getDb(): D1DatabaseLike | undefined {
  const e = env as unknown as Record<string, unknown> | undefined;
  const db = e?.DB as D1DatabaseLike | undefined;
  if (db && typeof db.prepare === "function") return db;
  return undefined;
}

const SCHEMA_STATEMENTS = [
  `CREATE TABLE IF NOT EXISTS submissions (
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
)`,
  `CREATE INDEX IF NOT EXISTS idx_submissions_status ON submissions(status)`,
  `CREATE INDEX IF NOT EXISTS idx_submissions_match
  ON submissions(business_name_norm, expected_amount_cents, status)`,
  `CREATE INDEX IF NOT EXISTS idx_submissions_founder ON submissions(founder_key, status)`,
  `CREATE TABLE IF NOT EXISTS unmatched_payments (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  business_name TEXT NOT NULL,
  business_name_norm TEXT NOT NULL,
  amount_cents INTEGER NOT NULL,
  payment_ref TEXT,
  payment_sender TEXT,
  received_at TEXT NOT NULL,
  reason TEXT NOT NULL DEFAULT 'no-match'
)`,
  // Confirmed Cash App payments, recorded by the payment check (Muse's
  // 5-minute cron) through POST /api/confirm-payment. This is the list the
  // Ad Builder gate checks: a founder who paid unlocks the builder. It is
  // also what the submit route matches against, so a founder who paid FIRST
  // (to unlock the builder) and submits SECOND goes live at submit time —
  // the cron already recorded the payment, so the submit can publish on it.
  // A payment is "used" once it has published exactly one listing; one
  // payment = one listing. A used payment still unlocks the builder for that
  // business name — the founder paid, they keep the tool.
  `CREATE TABLE IF NOT EXISTS confirmed_payments (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  business_name TEXT NOT NULL,
  business_name_norm TEXT NOT NULL,
  amount_cents INTEGER NOT NULL,
  payment_ref TEXT NOT NULL UNIQUE,
  payment_sender TEXT,
  confirmed_at TEXT NOT NULL,
  used_by_submission_id TEXT,
  used_at TEXT
)`,
  `CREATE INDEX IF NOT EXISTS idx_confirmed_payments_name
  ON confirmed_payments(business_name_norm, confirmed_at DESC)`,
  `CREATE INDEX IF NOT EXISTS idx_confirmed_payments_match
  ON confirmed_payments(business_name_norm, amount_cents, used_by_submission_id)`,
  // AI paint log — one row per Workers AI image painted. The generate-ad
  // route is gated on a confirmed payment AND capped per business name per
  // day, so a stranger cannot burn the free daily Neuron allowance or use
  // the painter as free compute. Paints are never stored; only the fact
  // that one happened, for the cap.
  `CREATE TABLE IF NOT EXISTS paint_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  business_name_norm TEXT NOT NULL,
  painted_at TEXT NOT NULL
)`,
  `CREATE INDEX IF NOT EXISTS idx_paint_log_name_day
  ON paint_log(business_name_norm, painted_at)`,
  // Monthly $6 billing (Gap 1) — one row per founder (founder_key). The $6
  // a month is a per-founder subscription that keeps ALL of their regular
  // listings live. The first month is covered by the $16 admittance fee, so
  // paid_through starts at publish time + 30 days. A $6 payment extends it
  // by 30 days from the later of (current paid_through, payment time) and
  // un-pauses the founder's listings. There is NO grace period: the moment
  // paid_through passes, the listings pause.
  `CREATE TABLE IF NOT EXISTS monthly_billing (
  founder_key TEXT PRIMARY KEY,
  business_name_norm TEXT NOT NULL,
  plan TEXT NOT NULL DEFAULT 'regular',
  paid_through TEXT NOT NULL,
  last_payment_ref TEXT,
  updated_at TEXT NOT NULL
)`,
  // Founder analytics (Gap 3) — server-side counters per live listing.
  // Views and clicks are counted here so the founder sees true totals, not
  // just what one browser saw. Yay/Nay/skips are counted here too (the
  // per-browser localStorage feedback still works for the visitor).
  `CREATE TABLE IF NOT EXISTS listing_stats (
  submission_id TEXT PRIMARY KEY,
  views INTEGER NOT NULL DEFAULT 0,
  clicks INTEGER NOT NULL DEFAULT 0,
  yay INTEGER NOT NULL DEFAULT 0,
  nay INTEGER NOT NULL DEFAULT 0,
  skips INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL
)`,
  // "What did you think of this ad?" notes, stored server-side so the
  // founder can read them (Gap 3). Capped at 300 chars each.
  `CREATE TABLE IF NOT EXISTS listing_notes (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  submission_id TEXT NOT NULL,
  note TEXT NOT NULL,
  created_at TEXT NOT NULL
)`,
  `CREATE INDEX IF NOT EXISTS idx_listing_notes_submission
  ON listing_notes(submission_id, created_at)`,
  // Reports (Gap 5) — a visitor flags a listing (spam, scam, broken link,
  // wrong content). A report NEVER removes a listing on its own; it only
  // flags it for Jen to review.
  `CREATE TABLE IF NOT EXISTS listing_reports (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  submission_id TEXT,
  business_name_norm TEXT NOT NULL,
  reason TEXT NOT NULL,
  note TEXT,
  created_at TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'open'
)`,
  `CREATE INDEX IF NOT EXISTS idx_listing_reports_status
  ON listing_reports(status, created_at)`,
  // Founder emails (Gap 6) — when a listing goes live, the founder is owed
  // an email with the two approved payment-chain messages. The worker cannot
  // send Gmail itself, so the email is queued here as 'pending' and the
  // payment-check cron (which has the Gmail connector) sends it and marks it
  // 'sent' through /api/founder-emails. Nothing is lost if the send is slow.
  `CREATE TABLE IF NOT EXISTS founder_emails (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  submission_id TEXT NOT NULL,
  founder_email TEXT NOT NULL,
  business_name TEXT NOT NULL,
  confirmation_message TEXT NOT NULL,
  next_steps_message TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending',
  created_at TEXT NOT NULL,
  sent_at TEXT
)`,
  `CREATE INDEX IF NOT EXISTS idx_founder_emails_status
  ON founder_emails(status, created_at)`,
  // Refund requests (Gap 4, refined by Jen) — a refund request REQUIRES the
  // founder to say why. The reason is a required field: no refund request
  // without it. Jen's reason: there has to be an issue behind a refund, and
  // she wants to know what it is so she can fix it and better her services.
  // A refund policy without feedback is pointless to her. The request is
  // logged here for Jen to read; the worker cannot send email itself.
  `CREATE TABLE IF NOT EXISTS refund_requests (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  submission_id TEXT,
  business_name_norm TEXT NOT NULL,
  founder_email TEXT,
  amount_cents INTEGER,
  reason TEXT NOT NULL,
  created_at TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'open'
)`,
  `CREATE INDEX IF NOT EXISTS idx_refund_requests_status
  ON refund_requests(status, created_at)`,
];

export async function ensureSchema(db: D1DatabaseLike): Promise<void> {
  // Idempotent: safe to run on every request that touches the queue, so the
  // tables exist even if the migration was never applied. One statement at a
  // time through prepare().run() — a single multi-statement string to D1
  // exec() fails in the local Workers runtime ("incomplete input" on the
  // first statement), while prepare().run() executes each statement cleanly.
  for (const statement of SCHEMA_STATEMENTS) {
    await db.prepare(statement).run();
  }
}

// Payment matching key: the business name exactly as the founder is told to
// put it in the Cash App note ("Put your business name in the note so we
// know it's you"). Lowercased, trimmed, inner whitespace collapsed — so
// "Halo Ledger", "halo  ledger" and "HALO LEDGER" all match each other.
// A name that does not match after normalising is NOT published; it is
// flagged in unmatched_payments for Jen / Muse to review by hand.
export function normalizeBusinessName(name: string): string {
  return name.trim().toLowerCase().replace(/\s+/g, " ");
}

// One founder, up to 3 listings (data model only — no user-facing limit is
// enforced yet, the ad-limit wording is not locked). The key is the founder's
// email when known, otherwise their normalised business name.
export function founderKey(email: string, businessName: string): string {
  const e = email.trim().toLowerCase();
  return e || `name:${normalizeBusinessName(businessName)}`;
}

export async function countFounding(db: D1DatabaseLike): Promise<number> {
  const row = await db
    .prepare(
      "SELECT COUNT(*) AS n FROM submissions WHERE plan = 'founding' AND status IN ('pending', 'live')",
    )
    .first<{ n: number }>();
  return typeof row?.n === "number" ? row.n : 0;
}

export type ConfirmedPaymentRow = {
  id: number;
  business_name: string;
  business_name_norm: string;
  amount_cents: number;
  payment_ref: string;
  payment_sender: string | null;
  confirmed_at: string;
  used_by_submission_id: string | null;
  used_at: string | null;
};

// Record a confirmed Cash App payment. Idempotent on payment_ref — the same
// receipt never records twice. Returns true when a new row was inserted.
export async function recordConfirmedPayment(
  db: D1DatabaseLike,
  payment: { businessName: string; amountCents: number; paymentRef: string; paymentSender?: string | null },
): Promise<boolean> {
  const now = new Date().toISOString();
  const result = await db
    .prepare(
      `INSERT OR IGNORE INTO confirmed_payments
       (business_name, business_name_norm, amount_cents, payment_ref, payment_sender, confirmed_at)
       VALUES (?, ?, ?, ?, ?, ?)`,
    )
    .bind(
      payment.businessName,
      normalizeBusinessName(payment.businessName),
      payment.amountCents,
      payment.paymentRef,
      payment.paymentSender || null,
      now,
    )
    .run();
  const meta = (result as { meta?: { changes?: number } }).meta;
  return typeof meta?.changes === "number" ? meta.changes > 0 : true;
}

// The gate check: the newest confirmed payment for this business name, used
// or not. A founder who paid keeps the builder unlocked even after their
// payment published a listing — the publish gate (one payment = one listing)
// is enforced separately, at publish time.
export async function findConfirmedPaymentByName(
  db: D1DatabaseLike,
  businessNameNorm: string,
): Promise<ConfirmedPaymentRow | null> {
  return db
    .prepare(
      `SELECT * FROM confirmed_payments
       WHERE business_name_norm = ?
       ORDER BY confirmed_at DESC LIMIT 1`,
    )
    .bind(businessNameNorm)
    .first<ConfirmedPaymentRow>();
}

export async function findConfirmedPaymentByRef(
  db: D1DatabaseLike,
  paymentRef: string,
): Promise<ConfirmedPaymentRow | null> {
  return db
    .prepare("SELECT * FROM confirmed_payments WHERE payment_ref = ? LIMIT 1")
    .bind(paymentRef)
    .first<ConfirmedPaymentRow>();
}

// The submit-time match: an UNUSED confirmed payment for this business name
// AND this exact amount. Oldest first — a founder who paid twice uses the
// earliest unused payment. Once used, a payment never publishes again.
export async function findUnusedConfirmedPayment(
  db: D1DatabaseLike,
  businessNameNorm: string,
  amountCents: number,
): Promise<ConfirmedPaymentRow | null> {
  return db
    .prepare(
      `SELECT * FROM confirmed_payments
       WHERE business_name_norm = ? AND amount_cents = ? AND used_by_submission_id IS NULL
       ORDER BY confirmed_at ASC LIMIT 1`,
    )
    .bind(businessNameNorm, amountCents)
    .first<ConfirmedPaymentRow>();
}

export async function markPaymentUsed(
  db: D1DatabaseLike,
  paymentRef: string,
  submissionId: string,
): Promise<void> {
  const now = new Date().toISOString();
  await db
    .prepare(
      `UPDATE confirmed_payments
       SET used_by_submission_id = ?, used_at = ?
       WHERE payment_ref = ? AND used_by_submission_id IS NULL`,
    )
    .bind(submissionId, now, paymentRef)
    .run();
}

// AI paint cap: at most PAINTS_PER_DAY_PER_BUSINESS paints per business
// name per UTC day. Counted from paint_log, so the cap holds across
// requests and Worker isolates.
export const PAINTS_PER_DAY_PER_BUSINESS = 10;

export async function countPaintsToday(
  db: D1DatabaseLike,
  businessNameNorm: string,
): Promise<number> {
  const dayStart = new Date().toISOString().slice(0, 10) + "T00:00:00.000Z";
  const row = await db
    .prepare(
      "SELECT COUNT(*) AS n FROM paint_log WHERE business_name_norm = ? AND painted_at >= ?",
    )
    .bind(businessNameNorm, dayStart)
    .first<{ n: number }>();
  return typeof row?.n === "number" ? row.n : 0;
}

export async function logPaint(db: D1DatabaseLike, businessNameNorm: string): Promise<void> {
  await db
    .prepare("INSERT INTO paint_log (business_name_norm, painted_at) VALUES (?, ?)")
    .bind(businessNameNorm, new Date().toISOString())
    .run();
}

// Live listings for the feed — only submissions whose payment was confirmed.
// Pending submissions are never returned here, so they never appear in the feed.
// Before reading, the pause sweep runs: any regular listing whose founder's
// $6 month has run out is paused first, so the feed never shows a listing
// that should be down. Founding listings are never paused.
export async function listLive(db: D1DatabaseLike): Promise<Listing[]> {
  await pauseOverdueListings(db);
  const { results } = await db
    .prepare(
      "SELECT * FROM submissions WHERE status = 'live' ORDER BY published_at DESC, submitted_at DESC",
    )
    .all<SubmissionRow>();
  return (results ?? []).map(rowToListing);
}

export type SubmissionRow = {
  id: string;
  founder_key: string;
  founder_email: string | null;
  business_name: string;
  business_name_norm: string;
  product: string;
  link: string | null;
  image_url: string | null;
  ai_image: string | null;
  headline: string;
  ad_line: string;
  layout: string | null;
  prompt: string | null;
  longer: number;
  tag: string;
  fundraiser_platform: string | null;
  fundraiser_link: string | null;
  fundraiser_line: string | null;
  fundraiser_goal: string | null;
  fundraiser_purpose: string | null;
  donate: number;
  donate_amount_cents: number;
  plan: string;
  expected_amount_cents: number;
  status: string;
  payment_ref: string | null;
  payment_sender: string | null;
  submitted_at: string;
  published_at: string | null;
};

export function rowToListing(row: SubmissionRow): Listing {
  return {
    id: row.id,
    name: row.business_name,
    line: row.ad_line,
    tag: row.tag,
    link: row.link || undefined,
    added: (row.published_at || row.submitted_at).slice(0, 10),
    real: true,
    fundraiserLink: row.fundraiser_link || undefined,
    fundraiserLine: row.fundraiser_line || undefined,
    fundraiserGoal: row.fundraiser_goal || undefined,
    fundraiserPurpose: row.fundraiser_purpose || undefined,
  };
}

// ---------------------------------------------------------------------------
// Gap 1 — Monthly $6 billing + pause on non-payment
// ---------------------------------------------------------------------------
// The $6 a month is a per-founder subscription (one subscription covers all
// of that founder's regular listings). Cash App cannot bill it automatically,
// so until Stripe/PayPal is live the rule is: if the $6 is late, ALL of the
// founder's regular listings pause until they pay; the moment they pay, the
// listings go back up. There is NO grace period. A month is 30 days.

export const MONTHLY_DAYS = 30;
const DAY_MS = 24 * 60 * 60 * 1000;

export function addMonthlyDays(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return new Date(Date.now() + MONTHLY_DAYS * DAY_MS).toISOString();
  return new Date(d.getTime() + MONTHLY_DAYS * DAY_MS).toISOString();
}

// A monthly payment is $6 exactly, or $6 plus one of the offered donations
// ($5 / $10 / $19). The one-time amounts ($19 founding, $16 admittance) are
// NOT monthly — they are handled at publish time, not here.
export function isMonthlyAmount(amountCents: number): boolean {
  if (amountCents === REGULAR_PRICE_CENTS) return true;
  const extra = amountCents - REGULAR_PRICE_CENTS;
  return extra === 500 || extra === 1000 || extra === 1900;
}

export type BillingRow = {
  founder_key: string;
  business_name_norm: string;
  plan: string;
  paid_through: string;
  last_payment_ref: string | null;
  updated_at: string;
};

export async function getBilling(db: D1DatabaseLike, founderKeyValue: string): Promise<BillingRow | null> {
  return db
    .prepare("SELECT * FROM monthly_billing WHERE founder_key = ? LIMIT 1")
    .bind(founderKeyValue)
    .first<BillingRow>();
}

// The founder_key for a business name, from their submissions (any status).
// The payment only carries a business name, so this is how a $6 payment
// finds the founder it belongs to.
export async function founderKeyForBusiness(
  db: D1DatabaseLike,
  businessNameNorm: string,
): Promise<string | null> {
  const row = await db
    .prepare(
      "SELECT founder_key FROM submissions WHERE business_name_norm = ? ORDER BY submitted_at DESC LIMIT 1",
    )
    .bind(businessNameNorm)
    .first<{ founder_key: string }>();
  return row?.founder_key ?? null;
}

// First month: when a regular listing is published, the $16 admittance
// covers the first 30 days. Only creates the billing row if the founder does
// not already have one — a second product does not reset the subscription.
export async function setBillingOnRegularPublish(
  db: D1DatabaseLike,
  founderKeyValue: string,
  businessNameNorm: string,
  publishedAtIso: string,
): Promise<void> {
  const now = new Date().toISOString();
  await db
    .prepare(
      `INSERT OR IGNORE INTO monthly_billing
       (founder_key, business_name_norm, plan, paid_through, last_payment_ref, updated_at)
       VALUES (?, ?, 'regular', ?, NULL, ?)`,
    )
    .bind(founderKeyValue, businessNameNorm, addMonthlyDays(publishedAtIso), now)
    .run();
}

// A $6 monthly payment: extend paid_through by 30 days from the later of
// (current paid_through, now) and un-pause the founder's listings. Returns
// whether it extended anything, the new paid-through date, and how many
// listings came back up.
export async function recordMonthlyPayment(
  db: D1DatabaseLike,
  businessNameNorm: string,
  paymentRef: string,
): Promise<{ extended: boolean; paidThrough: string | null; unpaused: number }> {
  const founderKeyValue = await founderKeyForBusiness(db, businessNameNorm);
  if (!founderKeyValue) return { extended: false, paidThrough: null, unpaused: 0 };
  const now = new Date().toISOString();
  const existing = await getBilling(db, founderKeyValue);
  const base = existing && existing.paid_through > now ? existing.paid_through : now;
  const paidThrough = addMonthlyDays(base);
  await db
    .prepare(
      `INSERT INTO monthly_billing
       (founder_key, business_name_norm, plan, paid_through, last_payment_ref, updated_at)
       VALUES (?, ?, 'regular', ?, ?, ?)
       ON CONFLICT(founder_key) DO UPDATE SET
         paid_through = excluded.paid_through,
         business_name_norm = excluded.business_name_norm,
         last_payment_ref = excluded.last_payment_ref,
         updated_at = excluded.updated_at`,
    )
    .bind(founderKeyValue, businessNameNorm, paidThrough, paymentRef, now)
    .run();
  const res = await db
    .prepare(
      "UPDATE submissions SET status = 'live' WHERE status = 'paused' AND plan = 'regular' AND founder_key = ?",
    )
    .bind(founderKeyValue)
    .run();
  const meta = (res as { meta?: { changes?: number } }).meta;
  const unpaused = typeof meta?.changes === "number" ? meta.changes : 0;
  return { extended: true, paidThrough, unpaused };
}

// Pause sweep: every live regular listing whose founder's paid-through date
// has passed goes to 'paused'. Founding listings are never touched. Only
// rows that are actually overdue are written.
export async function pauseOverdueListings(db: D1DatabaseLike): Promise<number> {
  const now = new Date().toISOString();
  const res = await db
    .prepare(
      `UPDATE submissions SET status = 'paused'
       WHERE status = 'live' AND plan = 'regular'
       AND founder_key IN (SELECT founder_key FROM monthly_billing WHERE paid_through < ?)`,
    )
    .bind(now)
    .run();
  const meta = (res as { meta?: { changes?: number } }).meta;
  return typeof meta?.changes === "number" ? meta.changes : 0;
}

export async function getSubmissionById(
  db: D1DatabaseLike,
  id: string,
): Promise<SubmissionRow | null> {
  return db
    .prepare("SELECT * FROM submissions WHERE id = ? LIMIT 1")
    .bind(id)
    .first<SubmissionRow>();
}

// ---------------------------------------------------------------------------
// Gap 3 — Founder analytics (server-side counters + notes)
// ---------------------------------------------------------------------------

const STAT_COLUMNS = {
  view: "views",
  click: "clicks",
  yay: "yay",
  nay: "nay",
  skip: "skips",
} as const;

export type StatEvent = keyof typeof STAT_COLUMNS;

export async function recordStatEvent(
  db: D1DatabaseLike,
  submissionId: string,
  event: StatEvent,
): Promise<void> {
  const col = STAT_COLUMNS[event];
  if (!col) return;
  const now = new Date().toISOString();
  // Column name comes from the fixed allowlist above, never from user input.
  await db
    .prepare(
      `INSERT INTO listing_stats (submission_id, ${col}, updated_at) VALUES (?, 1, ?)
       ON CONFLICT(submission_id) DO UPDATE SET ${col} = ${col} + 1, updated_at = excluded.updated_at`,
    )
    .bind(submissionId, now)
    .run();
}

export async function recordListingNote(
  db: D1DatabaseLike,
  submissionId: string,
  note: string,
): Promise<void> {
  const clean = note.trim().slice(0, 300);
  if (!clean) return;
  await db
    .prepare("INSERT INTO listing_notes (submission_id, note, created_at) VALUES (?, ?, ?)")
    .bind(submissionId, clean, new Date().toISOString())
    .run();
}

export type ListingStats = {
  submission_id: string;
  views: number;
  clicks: number;
  yay: number;
  nay: number;
  skips: number;
  notes: string[];
};

export async function getStatsForSubmission(
  db: D1DatabaseLike,
  submissionId: string,
): Promise<ListingStats> {
  const row = await db
    .prepare("SELECT * FROM listing_stats WHERE submission_id = ? LIMIT 1")
    .bind(submissionId)
    .first<{ views: number; clicks: number; yay: number; nay: number; skips: number }>();
  const notes = await db
    .prepare(
      "SELECT note FROM listing_notes WHERE submission_id = ? ORDER BY created_at DESC LIMIT 20",
    )
    .bind(submissionId)
    .all<{ note: string }>();
  return {
    submission_id: submissionId,
    views: row?.views ?? 0,
    clicks: row?.clicks ?? 0,
    yay: row?.yay ?? 0,
    nay: row?.nay ?? 0,
    skips: row?.skips ?? 0,
    notes: (notes.results ?? []).map((r) => r.note),
  };
}

// The founder's own listings, looked up by business name + the email they
// listed with. A submission that has an email on file only shows when the
// provided email matches it — so only the founder sees their stats. A
// submission with no email on file shows on the business name alone.
export async function getFounderSubmissions(
  db: D1DatabaseLike,
  businessNameNorm: string,
  email: string,
): Promise<{ submissions: SubmissionRow[]; billing: BillingRow | null }> {
  const emailNorm = (email || "").trim().toLowerCase();
  const { results } = await db
    .prepare(
      `SELECT * FROM submissions
       WHERE business_name_norm = ? AND status IN ('live', 'paused', 'pending')
       ORDER BY submitted_at DESC`,
    )
    .bind(businessNameNorm)
    .all<SubmissionRow>();
  const mine = (results ?? []).filter((r) => {
    if (!r.founder_email) return true;
    return !!emailNorm && r.founder_email.trim().toLowerCase() === emailNorm;
  });
  let billing: BillingRow | null = null;
  if (mine.length > 0) billing = await getBilling(db, mine[0].founder_key);
  return { submissions: mine, billing };
}

// ---------------------------------------------------------------------------
// Gap 5 — Report a listing
// ---------------------------------------------------------------------------

export const REPORT_REASONS = ["spam", "scam", "broken-link", "wrong-content", "other"] as const;

export async function insertReport(
  db: D1DatabaseLike,
  submissionId: string | null,
  businessNameNorm: string,
  reason: string,
  note: string,
): Promise<void> {
  await db
    .prepare(
      `INSERT INTO listing_reports
       (submission_id, business_name_norm, reason, note, created_at, status)
       VALUES (?, ?, ?, ?, ?, 'open')`,
    )
    .bind(submissionId, businessNameNorm, reason, note ? note.slice(0, 500) : null, new Date().toISOString())
    .run();
}

export type ReportRow = {
  id: number;
  submission_id: string | null;
  business_name_norm: string;
  reason: string;
  note: string | null;
  created_at: string;
  status: string;
};

export async function listOpenReports(db: D1DatabaseLike): Promise<ReportRow[]> {
  const { results } = await db
    .prepare("SELECT * FROM listing_reports WHERE status = 'open' ORDER BY created_at DESC LIMIT 50")
    .all<ReportRow>();
  return results ?? [];
}

// ---------------------------------------------------------------------------
// Gap 6 — Founder email queue (sent by the payment-check cron via Gmail)
// ---------------------------------------------------------------------------

export async function queueFounderEmail(
  db: D1DatabaseLike,
  submissionId: string,
  founderEmail: string | null,
  businessName: string,
  confirmationMessage: string,
  nextStepsMessage: string,
): Promise<void> {
  // No email on file — there is nobody to send to. The cron still reports
  // the publish to the main chat, so nothing is lost.
  if (!founderEmail || !founderEmail.includes("@")) return;
  await db
    .prepare(
      `INSERT INTO founder_emails
       (submission_id, founder_email, business_name, confirmation_message, next_steps_message, status, created_at)
       VALUES (?, ?, ?, ?, ?, 'pending', ?)`,
    )
    .bind(submissionId, founderEmail.trim(), businessName, confirmationMessage, nextStepsMessage, new Date().toISOString())
    .run();
}

export type FounderEmailRow = {
  id: number;
  submission_id: string;
  founder_email: string;
  business_name: string;
  confirmation_message: string;
  next_steps_message: string;
  status: string;
  created_at: string;
  sent_at: string | null;
};

export async function listPendingFounderEmails(db: D1DatabaseLike): Promise<FounderEmailRow[]> {
  const { results } = await db
    .prepare("SELECT * FROM founder_emails WHERE status = 'pending' ORDER BY created_at ASC LIMIT 50")
    .all<FounderEmailRow>();
  return results ?? [];
}

export async function markFounderEmailSent(db: D1DatabaseLike, id: number): Promise<void> {
  await db
    .prepare("UPDATE founder_emails SET status = 'sent', sent_at = ? WHERE id = ?")
    .bind(new Date().toISOString(), id)
    .run();
}

// ---------------------------------------------------------------------------
// Gap 4 — Refund requests (reason REQUIRED — Jen's rule)
// ---------------------------------------------------------------------------
// To request a refund, the founder HAS to say why — what the issue is. The
// reason is a required field, enforced server-side (at least 10 characters,
// so it is a real reason, not a blank or a single letter). No refund request
// without it. The feedback goes to Jen so she can fix what went wrong and
// better her services. The policy itself: the $19 founding fee and the $16
// admittance fee are non-refundable once the listing goes live; if a listing
// never goes live because of an error on Gatebreaker's side, a full refund
// is given; the $6 a month is cancel-anytime with no refund for the month
// already paid and no further charges.

export const REFUND_REASON_MIN_CHARS = 10;

export async function insertRefundRequest(
  db: D1DatabaseLike,
  submissionId: string | null,
  businessNameNorm: string,
  founderEmail: string | null,
  amountCents: number | null,
  reason: string,
): Promise<void> {
  await db
    .prepare(
      `INSERT INTO refund_requests
       (submission_id, business_name_norm, founder_email, amount_cents, reason, created_at, status)
       VALUES (?, ?, ?, ?, ?, ?, 'open')`,
    )
    .bind(submissionId, businessNameNorm, founderEmail, amountCents, reason.trim().slice(0, 2000), new Date().toISOString())
    .run();
}

export type RefundRequestRow = {
  id: number;
  submission_id: string | null;
  business_name_norm: string;
  founder_email: string | null;
  amount_cents: number | null;
  reason: string;
  created_at: string;
  status: string;
};

export async function listOpenRefundRequests(db: D1DatabaseLike): Promise<RefundRequestRow[]> {
  const { results } = await db
    .prepare("SELECT * FROM refund_requests WHERE status = 'open' ORDER BY created_at DESC LIMIT 50")
    .all<RefundRequestRow>();
  return results ?? [];
}
