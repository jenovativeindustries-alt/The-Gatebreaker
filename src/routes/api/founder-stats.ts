import { createFileRoute } from "@tanstack/react-router";

import {
  ensureSchema,
  getDb,
  getFounderSubmissions,
  getStatsForSubmission,
  normalizeBusinessName,
  rowToListing,
} from "~/lib/db-server";

// Founder stats lookup (Gap 3) — no accounts. A founder enters the business
// name and the email they listed with, and sees their listings with true
// totals (views, clicks, Yay/Nay, skips, notes) plus their billing status
// (plan, paid-through date). A listing that has an email on file only shows
// when the provided email matches it, so only the founder sees it.

function readField(value: unknown, max: number): string {
  return typeof value === "string" ? value.trim().slice(0, max) : "";
}

export const Route = createFileRoute("/api/founder-stats")({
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
        if (!businessName) {
          return Response.json({ ok: false, error: "incomplete" }, { status: 400 });
        }
        const db = getDb();
        if (!db) return Response.json({ ok: false, error: "not-configured" }, { status: 503 });
        await ensureSchema(db);
        const { submissions, billing } = await getFounderSubmissions(
          db,
          normalizeBusinessName(businessName),
          email,
        );
        const listings = [];
        for (const sub of submissions) {
          const stats = await getStatsForSubmission(db, sub.id);
          listings.push({
            id: sub.id,
            listing: rowToListing(sub),
            product: sub.product,
            plan: sub.plan,
            status: sub.status,
            headline: sub.headline,
            ad_line: sub.ad_line,
            link: sub.link,
            image_url: sub.image_url,
            tag: sub.tag,
            fundraiser_platform: sub.fundraiser_platform,
            fundraiser_link: sub.fundraiser_link,
            fundraiser_line: sub.fundraiser_line,
            fundraiser_goal: sub.fundraiser_goal,
            fundraiser_purpose: sub.fundraiser_purpose,
            published_at: sub.published_at,
            stats,
          });
        }
        return Response.json({
          ok: true,
          found: listings.length > 0,
          business_name: businessName,
          billing: billing
            ? { plan: billing.plan, paid_through: billing.paid_through }
            : null,
          listings,
        });
      },
    },
  },
});
