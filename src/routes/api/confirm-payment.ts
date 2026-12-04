import { createFileRoute } from "@tanstack/react-router";

import { env } from "cloudflare:workers";

import {
  ensureSchema,
  getDb,
  isMonthlyAmount,
  normalizeBusinessName,
  recordConfirmedPayment,
  recordMonthlyPayment,
} from "~/lib/db-server";

// Record a confirmed Cash App payment.
//
// The caller is the Cash App payment check (Muse's 5-minute cron): it reads
// the "You received" email, so the payment is confirmed BEFORE this endpoint
// is ever called. This endpoint only WRITES the confirmed payment into D1 —
// it never publishes anything. Recording it is what unlocks the Ad Builder
// for that business name (POST /api/check-payment reads this table), and
// what lets a later submit go live at submit time (the submit route matches
// a pending submission against this table).
//
// After recording, the caller also tries POST /api/publish-listing with the
// same payment. If no pending submission exists yet, that is EXPECTED in
// the pay-first flow — the founder paid to unlock the builder and has not
// submitted an ad yet — and publish-listing does NOT flag it, because the
// payment is already recorded here.
//
// Auth: the same Bearer token as /api/publish-listing (Cloudflare secret
// `wrangler secret put PUBLISH_TOKEN`, never in the repo, never in client
// code; local dev reads it from `.dev.vars`). If no token is configured at
// all, the endpoint refuses everything (fail closed).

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

export const Route = createFileRoute("/api/confirm-payment")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const configuredToken = getPublishToken();
        if (!configuredToken) {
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

        // Idempotent on payment_ref: the same receipt records exactly once.
        const recorded = await recordConfirmedPayment(db, {
          businessName,
          amountCents,
          paymentRef,
          paymentSender: paymentSender || null,
        });

        // Gap 1 — monthly $6 renewal: a $6 payment (or $6 plus a donation)
        // extends the founder's paid-through date by 30 days and brings any
        // paused listings back up. Only when this receipt was newly recorded
        // — a re-sent receipt must never extend twice.
        let monthly: { extended: boolean; paidThrough: string | null; unpaused: number } | null = null;
        if (recorded && isMonthlyAmount(amountCents)) {
          monthly = await recordMonthlyPayment(db, normalizeBusinessName(businessName), paymentRef);
        }

        return Response.json({
          ok: true,
          recorded,
          already: !recorded,
          business_name: businessName,
          amount_cents: amountCents,
          monthly,
        });
      },
    },
  },
});
