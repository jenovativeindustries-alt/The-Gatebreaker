import { createFileRoute } from "@tanstack/react-router";

import {
  REPORT_REASONS,
  ensureSchema,
  getDb,
  getSubmissionById,
  insertReport,
  normalizeBusinessName,
} from "~/lib/db-server";

// Report a listing (Gap 5). A visitor flags a listing — spam, scam, broken
// link, wrong content, or other — with an optional note. The report is
// stored for Jen to review. A report NEVER removes a listing on its own; it
// only flags it. Jen reads open reports through GET /api/reports (token).

function readField(value: unknown, max: number): string {
  return typeof value === "string" ? value.trim().slice(0, max) : "";
}

export const Route = createFileRoute("/api/report-listing")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        let body: Record<string, unknown>;
        try {
          body = (await request.json()) as Record<string, unknown>;
        } catch {
          return Response.json({ ok: false, error: "bad-json" }, { status: 400 });
        }
        const submissionId = readField(body.submission_id ?? body.id, 100);
        const businessName = readField(body.business_name ?? body.name, 120);
        const reason = readField(body.reason, 40);
        const note = readField(body.note, 500);
        if (!(REPORT_REASONS as readonly string[]).includes(reason)) {
          return Response.json({ ok: false, error: "incomplete" }, { status: 400 });
        }
        if (!submissionId && !businessName) {
          return Response.json({ ok: false, error: "incomplete" }, { status: 400 });
        }
        const db = getDb();
        if (!db) return Response.json({ ok: false, error: "not-configured" }, { status: 503 });
        await ensureSchema(db);
        let norm = businessName ? normalizeBusinessName(businessName) : "";
        let id: string | null = submissionId || null;
        if (id) {
          const sub = await getSubmissionById(db, id);
          if (sub) norm = sub.business_name_norm;
          else id = null;
        }
        if (!norm) {
          return Response.json({ ok: false, error: "not-found" }, { status: 404 });
        }
        await insertReport(db, id, norm, reason, note);
        return Response.json({ ok: true, received: true });
      },
    },
  },
});
