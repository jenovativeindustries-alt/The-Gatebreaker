import { createFileRoute } from "@tanstack/react-router";

import { env } from "cloudflare:workers";

import {
  REFUND_REASON_MIN_CHARS,
  ensureSchema,
  getDb,
  getSubmissionById,
  insertRefundRequest,
  listOpenRefundRequests,
  normalizeBusinessName,
} from "~/lib/db-server";

// Refund requests (Gap 4, refined by Jen).
//
// A refund request REQUIRES the founder to say why — what the issue is. The
// reason is a required field, enforced server-side (at least
// REFUND_REASON_MIN_CHARS characters, so it is a real reason, not a blank or
// a single letter). No refund request without it. Jen's reason: there has to
// be an issue behind a refund, and she wants to know what it is so she can
// fix it and better her services. A refund policy without feedback is
// pointless to her.
//
// POST /api/refund-request — { business_name, email?, submission_id?,
//   amount_cents?, reason } — stores the request for Jen to read. The worker
// cannot send email itself, so the request is logged here; Jen reads open
// requests through the token-gated GET below.
//
// The policy: the $19 founding fee and the $16 admittance fee are
// non-refundable once the listing goes live; if a listing never goes live
// because of an error on Gatebreaker's side, a full refund is given; the $6
// a month is cancel-anytime with no refund for the month already paid and no
// further charges.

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

export const Route = createFileRoute("/api/refund-request")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        // Jen / Muse only: list open refund requests (with the reasons, so
        // Jen can read what went wrong and fix it).
        const configuredToken = getPublishToken();
        if (!configuredToken) {
          return Response.json({ ok: false, error: "not-configured" }, { status: 503 });
        }
        const auth = request.headers.get("authorization") || "";
        const presented = auth.startsWith("Bearer ") ? auth.slice(7) : "";
        if (!presented || presented !== configuredToken) {
          return Response.json({ ok: false, error: "unauthorized" }, { status: 401 });
        }
        const db = getDb();
        if (!db) return Response.json({ ok: false, error: "not-configured" }, { status: 503 });
        await ensureSchema(db);
        return Response.json({ ok: true, requests: await listOpenRefundRequests(db) });
      },
      POST: async ({ request }) => {
        let body: Record<string, unknown>;
        try {
          body = (await request.json()) as Record<string, unknown>;
        } catch {
          return Response.json({ ok: false, error: "bad-json" }, { status: 400 });
        }
        const businessName = readField(body.business_name ?? body.name, 120);
        const email = readField(body.email, 200);
        const submissionId = readField(body.submission_id ?? body.id, 100);
        const amountCents = Number(body.amount_cents);
        const reason = readField(body.reason, 2000);
        if (!businessName) {
          return Response.json({ ok: false, error: "incomplete" }, { status: 400 });
        }
        // The reason is REQUIRED — no refund request without it, and it has
        // to be a real reason, not a blank or a single letter.
        if (!reason || reason.length < REFUND_REASON_MIN_CHARS) {
          return Response.json(
            { ok: false, error: "reason-required", min_chars: REFUND_REASON_MIN_CHARS },
            { status: 400 },
          );
        }
        const db = getDb();
        if (!db) return Response.json({ ok: false, error: "not-configured" }, { status: 503 });
        await ensureSchema(db);
        let id: string | null = submissionId || null;
        if (id) {
          const sub = await getSubmissionById(db, id);
          if (!sub) id = null;
        }
        await insertRefundRequest(
          db,
          id,
          normalizeBusinessName(businessName),
          email || null,
          Number.isInteger(amountCents) && amountCents > 0 ? amountCents : null,
          reason,
        );
        return Response.json({ ok: true, received: true });
      },
    },
  },
});
