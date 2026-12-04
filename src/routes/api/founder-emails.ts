import { createFileRoute } from "@tanstack/react-router";

import { env } from "cloudflare:workers";

import {
  ensureSchema,
  getDb,
  listPendingFounderEmails,
  markFounderEmailSent,
} from "~/lib/db-server";

// Founder emails (Gap 6) — the queue the payment-check cron drains.
//
// When a listing goes live, the worker queues a "you're live" email here
// (the founder's email + the two approved payment-chain messages). The
// worker cannot send Gmail itself, so the cron — which has the Gmail
// connector — reads the pending queue (GET, token-gated), sends each email
// from g8tebreaker@gmail.com, then marks it sent (POST { id }, token-gated).
// The cron's main-chat report is unchanged; the founder email goes out
// alongside it.

function getPublishToken(): string {
  const e = env as unknown as Record<string, unknown> | undefined;
  const fromEnv = typeof e?.PUBLISH_TOKEN === "string" ? (e.PUBLISH_TOKEN as string) : "";
  if (fromEnv) return fromEnv;
  const fromProcess =
    typeof process !== "undefined" ? process.env?.PUBLISH_TOKEN : undefined;
  return typeof fromProcess === "string" ? fromProcess : "";
}

function requireToken(request: Request): boolean {
  const configuredToken = getPublishToken();
  if (!configuredToken) return false;
  const auth = request.headers.get("authorization") || "";
  const presented = auth.startsWith("Bearer ") ? auth.slice(7) : "";
  return !!presented && presented === configuredToken;
}

export const Route = createFileRoute("/api/founder-emails")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        if (!requireToken(request)) {
          return Response.json({ ok: false, error: "unauthorized" }, { status: 401 });
        }
        const db = getDb();
        if (!db) return Response.json({ ok: false, error: "not-configured" }, { status: 503 });
        await ensureSchema(db);
        return Response.json({ ok: true, emails: await listPendingFounderEmails(db) });
      },
      POST: async ({ request }) => {
        if (!requireToken(request)) {
          return Response.json({ ok: false, error: "unauthorized" }, { status: 401 });
        }
        let body: Record<string, unknown>;
        try {
          body = (await request.json()) as Record<string, unknown>;
        } catch {
          return Response.json({ ok: false, error: "bad-json" }, { status: 400 });
        }
        const id = Number(body.id);
        if (!Number.isInteger(id) || id <= 0) {
          return Response.json({ ok: false, error: "incomplete" }, { status: 400 });
        }
        const db = getDb();
        if (!db) return Response.json({ ok: false, error: "not-configured" }, { status: 503 });
        await ensureSchema(db);
        await markFounderEmailSent(db, id);
        return Response.json({ ok: true, marked_sent: id });
      },
    },
  },
});
