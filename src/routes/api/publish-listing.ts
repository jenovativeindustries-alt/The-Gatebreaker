import { createFileRoute } from "@tanstack/react-router";

import { env } from "cloudflare:workers";

import {
  ensureSchema,
  findConfirmedPaymentByRef,
  getDb,
  markPaymentUsed,
  normalizeBusinessName,
  queueFounderEmail,
  recordConfirmedPayment,
  rowToListing,
  setBillingOnRegularPublish,
  type SubmissionRow,
} from "~/lib/db-server";
import {
  NEXT_STEPS_MESSAGE,
  PAYMENT_CONFIRMED_MESSAGE,
} from "~/lib/payment-chain";

// Publish a listing — the payment-first gate. NOTHING goes live through this
// endpoint without a confirmed payment match.
//
// The caller is the Cash App payment check (Muse's 5-minute cron): it reads
// the "You received" email, so the payment is confirmed BEFORE this endpoint
// is ever called. This endpoint then enforces the match — the business name
// from the Cash App note plus the exact amount must match a PENDING
// submission. No match, no publish: the payment is flagged in
// unmatched_payments for Jen / Muse to review by hand.
//
// Auth: Bearer token. The token lives ONLY as a Cloudflare secret
// (`wrangler secret put PUBLISH_TOKEN`) — never in the repo, never in client
// code. Local dev reads it from `.dev.vars` (gitignored, test-only). If no
// token is configured at all, the endpoint refuses everything (fail closed).

function getPublishToken(): string {
  const e = env as unknown as Record<string, unknown> | undefined;
  const fromEnv = typeof e?.PUBLISH_TOKEN === "string" ? (e.PUBLISH_TOKEN as string) : "";
  if (fromEnv) return fromEnv;
  const fromProcess =
    typeof process !== "undefined" ? process.env?.PUBLISH_TOKEN : undefined;
  return typeof fromProcess === "string" ? fromProcess : "";
}

function readField(value: unknown, max: number): string {
  return typeof value === "string" ? value.trim().slice(0, max) : "";
}

export const Route = createFileRoute("/api/publish-listing")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const configuredToken = getPublishToken();
        if (!configuredToken) {
          // No secret set anywhere: refuse everything. A publish endpoint
          // that works without a secret would let anyone list for free.
          return Response.json({ ok: false, error: "not-configured" }, { status: 503 });
        }
        const auth = request.headers.get("authorization") || "";
        const presented = auth.startsWith("Bearer ") ? auth.slice(7) : "";
        if (!presented || presented !== configuredToken) {
          return Response.json({ ok: false, error: "unauthorized" }, { status: 401 });
        }

        let body: Record<string, unknown>;
        try {
          body = (await request.json()) as Record<string, unknown>;
        } catch {
          return Response.json({ ok: false, error: "bad-json" }, { status: 400 });
        }

        // A confirmed payment is REQUIRED — its reference (the Cash App
        // receipt / email id), the business name from the Cash App note, and
        // the exact amount. Any of these missing means no publish.
        const businessName = readField(body.business_name ?? body.name, 120);
        const amountCents = Number(body.amount_cents);
        const paymentRef = readField(body.payment_ref ?? body.payment_email_id, 300);
        const paymentSender = readField(body.payment_sender ?? body.sender, 200);
        if (!businessName || !Number.isInteger(amountCents) || amountCents <= 0 || !paymentRef) {
          return Response.json(
            { ok: false, error: "payment-required" },
            { status: 400 },
          );
        }

        const db = getDb();
        if (!db) {
          return Response.json({ ok: false, error: "not-configured" }, { status: 503 });
        }
        await ensureSchema(db);

        const norm = normalizeBusinessName(businessName);
        const now = new Date().toISOString();

        // Idempotent: the same confirmed payment never publishes twice.
        const already = await db
          .prepare("SELECT * FROM submissions WHERE payment_ref = ? AND status = 'live' LIMIT 1")
          .bind(paymentRef)
          .first<SubmissionRow>();
        if (already) {
          return Response.json({
            ok: true,
            already: true,
            listing: rowToListing(already),
            founder_email: already.founder_email,
            business_name: already.business_name,
            messages: {
              confirmation: PAYMENT_CONFIRMED_MESSAGE,
              next_steps: NEXT_STEPS_MESSAGE,
            },
          });
        }

        // The gate: a PENDING submission whose normalised business name AND
        // expected amount both match the confirmed payment. Oldest first.
        // Valid amounts: 1900 = founding ($19 once, for life); 1600 =
        // regular admittance ($16 one-time, then $6 a month); 600 = regular
        // monthly. The submit route sets the expected amount from the plan,
        // so a $16 payment matches a regular submission exactly.
        const pending = await db
          .prepare(
            `SELECT * FROM submissions
             WHERE business_name_norm = ? AND expected_amount_cents = ? AND status = 'pending'
             ORDER BY submitted_at ASC LIMIT 1`,
          )
          .bind(norm, amountCents)
          .first<SubmissionRow>();

        if (!pending) {
          // No pending submission matches this confirmed payment. In the
          // pay-first flow that is EXPECTED — the founder paid to unlock the
          // Ad Builder and has not submitted an ad yet — so a payment that
          // is already recorded in confirmed_payments is NOT flagged; it is
          // waiting for its submission, and the submit route will publish on
          // it when the founder submits. Only a payment that was never
          // recorded (never went through /api/confirm-payment) is genuinely
          // unmatched and gets flagged for Jen / Muse to review.
          const recorded = await findConfirmedPaymentByRef(db, paymentRef);
          if (recorded) {
            return Response.json(
              { ok: false, error: "no-match", flagged: false, reason: "awaiting-submission" },
              { status: 404 },
            );
          }
          await db
            .prepare(
              `INSERT INTO unmatched_payments
               (business_name, business_name_norm, amount_cents, payment_ref, payment_sender, received_at, reason)
               VALUES (?, ?, ?, ?, ?, ?, 'no-match')`,
            )
            .bind(businessName, norm, amountCents, paymentRef, paymentSender || null, now)
            .run();
          return Response.json({ ok: false, error: "no-match", flagged: true }, { status: 404 });
        }

        await db
          .prepare(
            `UPDATE submissions
             SET status = 'live', payment_ref = ?, payment_sender = ?, published_at = ?
             WHERE id = ? AND status = 'pending'`,
          )
          .bind(paymentRef, paymentSender || null, now, pending.id)
          .run();

        // Record the payment as confirmed (and used by this listing) so it
        // also unlocks the Ad Builder for this business name — the founder
        // paid, they keep the tool. INSERT OR IGNORE: the cron may already
        // have recorded it through /api/confirm-payment.
        await recordConfirmedPayment(db, {
          businessName,
          amountCents,
          paymentRef,
          paymentSender: paymentSender || null,
        });
        await markPaymentUsed(db, paymentRef, pending.id);

        const live = await db
          .prepare("SELECT * FROM submissions WHERE id = ?")
          .bind(pending.id)
          .first<SubmissionRow>();
        if (!live || live.status !== "live") {
          return Response.json({ ok: false, error: "publish-failed" }, { status: 500 });
        }

        // Gap 1 — a regular listing's $16 admittance covers its first 30
        // days. The billing row is created here (only if the founder does
        // not already have one); from here the $6 a month keeps it live, and
        // the pause sweep takes it down if the $6 stops.
        if (live.plan === "regular") {
          await setBillingOnRegularPublish(db, live.founder_key, live.business_name_norm, now);
        }

        // Gap 6 — the founder is owed an email that their ad is live. The
        // worker cannot send Gmail itself, so the email is queued here and
        // the payment-check cron (which has the Gmail connector) sends it
        // and marks it sent through /api/founder-emails.
        await queueFounderEmail(
          db,
          live.id,
          live.founder_email,
          live.business_name,
          PAYMENT_CONFIRMED_MESSAGE,
          NEXT_STEPS_MESSAGE,
        );

        // The cron worker sends these exact words to the founder — the
        // endpoint only publishes; it never sends mail itself.
        return Response.json({
          ok: true,
          listing: rowToListing(live),
          founder_email: live.founder_email,
          business_name: live.business_name,
          messages: {
            confirmation: PAYMENT_CONFIRMED_MESSAGE,
            next_steps: NEXT_STEPS_MESSAGE,
          },
        });
      },
    },
  },
});
