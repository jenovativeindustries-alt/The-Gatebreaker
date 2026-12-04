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
export async function listLive(db: D1DatabaseLike): Promise<Listing[]> {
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
