import { createFileRoute } from "@tanstack/react-router";

import {
  ensureSchema,
  findConfirmedPaymentByName,
  getDb,
  normalizeBusinessName,
} from "~/lib/db-server";

// The Ad Builder gate check. The founder types their business name exactly
// as they put it in the Cash App note; this route checks it against the
// confirmed-payments list in D1 (populated by the payment check through
// POST /api/confirm-payment when a payment is confirmed).
//
// No auth: the founder has no account, and the business name is not a
// secret — it is the name that will be public on their listing. The only
// thing this reveals is whether that name has a confirmed payment, which is
// what the gate is for. It publishes NOTHING: a "paid" answer only unlocks
// the builder in that browser. The listing itself still goes live only
// through the publish flow, after a confirmed payment match.
//
// Response: { ok, paid, amount_cents?, business_name? }.
// `amount_cents` is the amount actually paid — the browser derives the
// optional donation from it (amount minus the plan price), so the donation
// the founder chose at the gate is whatever they actually paid, never a
// guess that could break the payment match at submit time.

function readField(value: unknown, max: number): string {
  return typeof value === "string" ? value.trim().slice(0, max) : "";
}

export const Route = createFileRoute("/api/check-payment")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        let body: Record<string, unknown>;
        try {
          body = (await request.json()) as Record<string, unknown>;
        } catch {
          return Response.json({ ok: false, error: "bad-json" }, { status: 400 });
        }

        const businessName = readField(body.business_name ?? body.name, 120);
        if (!businessName) {
          return Response.json({ ok: false, error: "incomplete" }, { status: 400 });
        }

        const db = getDb();
        if (!db) {
          // No database yet (not deployed on Cloudflare) — say so plainly.
          // The gate stays locked and the founder is told to come back once
          // the site is live; nothing is pretended.
          return Response.json({ ok: false, error: "not-configured" }, { status: 503 });
        }
        await ensureSchema(db);

        const payment = await findConfirmedPaymentByName(
          db,
          normalizeBusinessName(businessName),
        );
        if (!payment) {
          return Response.json({ ok: true, paid: false, business_name: businessName });
        }

        return Response.json({
          ok: true,
          paid: true,
          amount_cents: payment.amount_cents,
          business_name: payment.business_name,
        });
      },
    },
  },
});
