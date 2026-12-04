import { createFileRoute } from "@tanstack/react-router";

import {
  ensureSchema,
  getDb,
  getSubmissionById,
  normalizeBusinessName,
  rowToListing,
} from "~/lib/db-server";

// Edit a listing (Gap 3) — no accounts. A founder sends their business name
// and the email they listed with, plus the listing id and the fields to
// change. The listing keeps its status (live stays live, paused stays
// paused) and its payment — only the content changes. A listing that has an
// email on file only edits when the provided email matches it.

function readField(value: unknown, max: number): string {
  return typeof value === "string" ? value.trim().slice(0, max) : "";
}

function safeHttpUrl(raw: string): string {
  const v = raw.trim();
  if (!v) return "";
  try {
    const u = new URL(v.startsWith("http") ? v : `https://${v}`);
    if ((u.protocol !== "http:" && u.protocol !== "https:") || !u.hostname) return "";
    return u.href;
  } catch {
    return "";
  }
}

const TAGS = ["Finance", "Health", "Social", "Media", "Photography", "Tools"] as const;

export const Route = createFileRoute("/api/edit-listing")({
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
        const email = readField(body.email, 200);
        const submissionId = readField(body.submission_id ?? body.id, 100);
        if (!businessName || !submissionId) {
          return Response.json({ ok: false, error: "incomplete" }, { status: 400 });
        }
        const db = getDb();
        if (!db) return Response.json({ ok: false, error: "not-configured" }, { status: 503 });
        await ensureSchema(db);
        const sub = await getSubmissionById(db, submissionId);
        if (!sub || sub.business_name_norm !== normalizeBusinessName(businessName)) {
          return Response.json({ ok: false, error: "not-found" }, { status: 404 });
        }
        // Only the founder edits it: if the listing has an email on file,
        // the provided email must match it.
        if (sub.founder_email && sub.founder_email.trim().toLowerCase() !== email.trim().toLowerCase()) {
          return Response.json({ ok: false, error: "not-found" }, { status: 404 });
        }
        if (sub.status !== "live" && sub.status !== "paused") {
          return Response.json({ ok: false, error: "not-editable" }, { status: 400 });
        }

        const product = readField(body.product, 120);
        const link = safeHttpUrl(readField(body.link, 300));
        const imageUrl = safeHttpUrl(readField(body.image_url ?? body.imageUrl, 300));
        const headline = readField(body.headline, 120);
        const adLine = readField(body.ad_line ?? body.line, 600);
        const tagRaw = readField(body.tag, 40);
        const tag = (TAGS as readonly string[]).includes(tagRaw) ? tagRaw : sub.tag;
        const fundraiserPlatform = readField(body.fundraiser_platform ?? body.fundraiserPlatform, 40);
        const fundraiserLink = safeHttpUrl(readField(body.fundraiser_link ?? body.fundraiserLink, 300));
        const fundraiserLine = readField(body.fundraiser_line ?? body.fundraiserLine, 200);
        const fundraiserGoal = readField(body.fundraiser_goal ?? body.fundraiserGoal, 120);
        const fundraiserPurpose = readField(body.fundraiser_purpose ?? body.fundraiserPurpose, 200);
        if (!product || !adLine) {
          return Response.json({ ok: false, error: "incomplete" }, { status: 400 });
        }

        await db
          .prepare(
            `UPDATE submissions SET
             product = ?, link = ?, image_url = ?, headline = ?, ad_line = ?, tag = ?,
             fundraiser_platform = ?, fundraiser_link = ?, fundraiser_line = ?,
             fundraiser_goal = ?, fundraiser_purpose = ?
             WHERE id = ?`,
          )
          .bind(
            product,
            link || null,
            imageUrl || null,
            headline || sub.headline,
            adLine,
            tag,
            fundraiserPlatform || null,
            fundraiserLink || null,
            fundraiserLine || null,
            fundraiserGoal || null,
            fundraiserPurpose || null,
            sub.id,
          )
          .run();

        const updated = await getSubmissionById(db, sub.id);
        if (!updated) return Response.json({ ok: false, error: "not-found" }, { status: 404 });
        return Response.json({ ok: true, listing: rowToListing(updated), status: updated.status });
      },
    },
  },
});
