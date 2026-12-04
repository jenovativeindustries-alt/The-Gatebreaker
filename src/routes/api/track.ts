import { createFileRoute } from "@tanstack/react-router";

import {
  ensureSchema,
  getDb,
  getStatsForSubmission,
  getSubmissionById,
  recordListingNote,
  recordStatEvent,
  type StatEvent,
} from "~/lib/db-server";

// Founder analytics, server-side (Gap 3).
//
// POST /api/track — record one event for a live listing:
//   { listing_id, event: "view" | "click" | "yay" | "nay" | "skip", note? }
//   "note" records a "What did you think of this ad?" note (max 300 chars).
//   Only real D1 listings are tracked (the card must carry a submission id);
//   example cards are not tracked. The client dedups views per session, so
//   one page load is one view. This is not bot-proof — there are no accounts
//   and no IP tracking, by design — but it gives the founder true totals
//   across all visitors instead of one browser's counts.
//
// GET /api/track?listing_id=... — the listing's totals (public, so the card
// can show "Seen by X · Y clicks" as social proof).

function readField(value: unknown, max: number): string {
  return typeof value === "string" ? value.trim().slice(0, max) : "";
}

const EVENTS = ["view", "click", "yay", "nay", "skip", "note"] as const;

export const Route = createFileRoute("/api/track")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const url = new URL(request.url);
        const listingId = (url.searchParams.get("listing_id") || "").trim();
        if (!listingId) {
          return Response.json({ ok: false, error: "incomplete" }, { status: 400 });
        }
        const db = getDb();
        if (!db) return Response.json({ ok: true, stats: null });
        try {
          await ensureSchema(db);
          const sub = await getSubmissionById(db, listingId);
          if (!sub) return Response.json({ ok: false, error: "not-found" }, { status: 404 });
          return Response.json({ ok: true, stats: await getStatsForSubmission(db, listingId) });
        } catch {
          return Response.json({ ok: true, stats: null });
        }
      },
      POST: async ({ request }) => {
        let body: Record<string, unknown>;
        try {
          body = (await request.json()) as Record<string, unknown>;
        } catch {
          return Response.json({ ok: false, error: "bad-json" }, { status: 400 });
        }
        const listingId = readField(body.listing_id ?? body.submission_id, 100);
        const event = readField(body.event, 20);
        if (!listingId || !(EVENTS as readonly string[]).includes(event)) {
          return Response.json({ ok: false, error: "incomplete" }, { status: 400 });
        }
        const db = getDb();
        if (!db) return Response.json({ ok: false, error: "not-configured" }, { status: 503 });
        await ensureSchema(db);
        const sub = await getSubmissionById(db, listingId);
        if (!sub) return Response.json({ ok: false, error: "not-found" }, { status: 404 });
        if (event === "note") {
          const note = readField(body.note, 300);
          if (!note) return Response.json({ ok: false, error: "incomplete" }, { status: 400 });
          await recordListingNote(db, listingId, note);
        } else {
          await recordStatEvent(db, listingId, event as StatEvent);
        }
        return Response.json({ ok: true, stats: await getStatsForSubmission(db, listingId) });
      },
    },
  },
});
