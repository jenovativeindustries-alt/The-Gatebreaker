import { createFileRoute } from "@tanstack/react-router";

import {
  FOUNDING_LIMIT,
  FOUNDING_PRICE_CENTS,
  REGULAR_ADMITTANCE_CENTS,
  countFounding,
  ensureSchema,
  findUnusedConfirmedPayment,
  founderKey,
  getDb,
  markPaymentUsed,
  normalizeBusinessName,
  queueFounderEmail,
  setBillingOnRegularPublish,
  type SubmissionRow,
} from "~/lib/db-server";
import {
  NEXT_STEPS_MESSAGE,
  PAYMENT_CONFIRMED_MESSAGE,
} from "~/lib/payment-chain";

// Submit a listing — stores it as PENDING, unless a confirmed payment
// already matches it, in which case it goes live right here. That is the
// pay-first flow: the founder paid to unlock the Ad Builder (the payment
// check recorded it in confirmed_payments through /api/confirm-payment),
// then built and submitted. The payment was already confirmed BEFORE this
// submit, so publishing on it does not break the payment-first rule — the
// submit only CONSUMES a confirmed payment, it never creates one. No
// matching unused confirmed payment, no publish: the listing stays pending
// until the payment lands and the cron calls /api/publish-listing.
// Pay-first: the response carries the exact amount to pay, so the founder
// pays that and the payment check can match it. If no database is configured
// yet, the route says so and the browser falls back to emailing Jen —
// nothing is lost, nothing is pretended to be stored.

const LIMITS = {
  business_name: 120,
  email: 200,
  product: 120,
  link: 300,
  image_url: 300,
  headline: 120,
  ad_line: 600,
  layout: 40,
  prompt: 600,
  tag: 40,
  fundraiser_platform: 40,
  fundraiser_link: 300,
  fundraiser_line: 200,
  fundraiser_goal: 120,
  fundraiser_purpose: 200,
} as const;

const TAGS = ["Finance", "Health", "Social", "Media", "Photography", "Tools"] as const;

function readField(value: unknown, max: number): string {
  return typeof value === "string" ? value.trim().slice(0, max) : "";
}

function safeHttpUrl(raw: string): string {
  const v = raw.trim();
  if (!v) return "";
  try {
    const u = new URL(v.startsWith("http") ? v : `https://${v}`);
    // Require a real host: "http:javascript:..." parses with protocol http:
    // but no hostname, and must never become a link. javascript: / data: /
    // blob: / file: schemes are rejected by the protocol check.
    if ((u.protocol !== "http:" && u.protocol !== "https:") || !u.hostname) return "";
    return u.href;
  } catch {
    return "";
  }
}

// One founder, at most this many PENDING submissions. The intake is open by
// design (no account), so without a cap one actor could flood D1 with junk
// pending rows. Live listings are unaffected — this counts pending only.
const MAX_PENDING_PER_FOUNDER = 5;

function readInt(value: unknown, fallback: number): number {
  const n = typeof value === "number" ? value : parseInt(String(value ?? ""), 10);
  return Number.isFinite(n) ? n : fallback;
}

export const Route = createFileRoute("/api/submit-listing")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        // Reject absurdly large bodies before parsing — every field is
        // length-capped, so a multi-megabyte body is abuse, not a listing.
        const contentLength = Number(request.headers.get("content-length") || 0);
        if (Number.isFinite(contentLength) && contentLength > 2_000_000) {
          return Response.json({ ok: false, error: "too-large" }, { status: 413 });
        }

        let body: Record<string, unknown>;
        try {
          body = (await request.json()) as Record<string, unknown>;
        } catch {
          return Response.json({ ok: false, error: "bad-json" }, { status: 400 });
        }

        // Honeypot, enforced server-side: the Ad Builder form carries a
        // hidden field a human never sees and never fills. The browser
        // checks it too, but a direct POST bypasses the browser — so the
        // server rejects a filled honeypot as well. Bots fill it; people
        // do not.
        if (typeof body.honeypot === "string" && body.honeypot.trim() !== "") {
          return Response.json({ ok: false, error: "incomplete" }, { status: 400 });
        }

        const businessName = readField(body.business_name ?? body.name, LIMITS.business_name);
        const product = readField(body.product, LIMITS.product);
        const email = readField(body.email, LIMITS.email);
        const headline = readField(body.headline, LIMITS.headline) || product;
        const adLine = readField(body.ad_line ?? body.line ?? body.pitch, LIMITS.ad_line);
        if (!businessName || !product || !adLine) {
          return Response.json({ ok: false, error: "incomplete" }, { status: 400 });
        }
        if (email && !email.includes("@")) {
          return Response.json({ ok: false, error: "bad-email" }, { status: 400 });
        }

        // Optional donation to Gatebreaker, added to the payment (Ad Builder
        // offers $5 / $10 / $19). Only those amounts are accepted.
        const donateCents = [0, 500, 1000, 1900].includes(readInt(body.donate_amount_cents, 0))
          ? readInt(body.donate_amount_cents, 0)
          : 0;

        const tagRaw = readField(body.tag, LIMITS.tag);
        const tag = (TAGS as readonly string[]).includes(tagRaw) ? tagRaw : "Tools";

        // The AI-painted image is a data URL; cap it so one submission cannot
        // flood the database. Only raster images are accepted — never SVG:
        // an SVG data URL can carry embedded scripts, and while the feed
        // never renders stored images today, a raster-only rule means a
        // stored SVG can never become an execution vector later. R2 is the
        // production home for painted images (see the TODO in
        // src/routes/api/generate-ad.ts).
        const aiImageRaw = typeof body.ai_image === "string" ? body.ai_image : "";
        const aiImage =
          aiImageRaw.startsWith("data:image/jpeg;") ||
          aiImageRaw.startsWith("data:image/png;") ||
          aiImageRaw.startsWith("data:image/webp;")
            ? aiImageRaw.slice(0, 1_000_000)
            : "";

        const db = getDb();
        if (!db) {
          // No database yet (not deployed on Cloudflare) — say so plainly so
          // the browser falls back to emailing Jen. Never pretend it stored.
          return Response.json({ ok: false, error: "not-configured" }, { status: 503 });
        }

        await ensureSchema(db);

        // Gap 3 — edit, not duplicate: if this founder already has a LIVE or
        // PAUSED listing for the SAME product (same business name + email),
        // update that listing instead of creating a second one. The founder
        // already paid for it; resubmitting is how they change the words,
        // the link, or the picture. The listing keeps its status, its
        // publish date, and its payment — only the content changes.
        const existingSame = await db
          .prepare(
            `SELECT * FROM submissions
             WHERE founder_key = ? AND LOWER(TRIM(product)) = ? AND status IN ('live', 'paused')
             ORDER BY submitted_at DESC LIMIT 1`,
          )
          .bind(founderKey(email, businessName), product.trim().toLowerCase())
          .first<SubmissionRow>();
        if (existingSame) {
          await db
            .prepare(
              `UPDATE submissions SET
               link = ?, image_url = ?, ai_image = ?, headline = ?, ad_line = ?,
               layout = ?, prompt = ?, longer = ?, tag = ?,
               fundraiser_platform = ?, fundraiser_link = ?, fundraiser_line = ?,
               fundraiser_goal = ?, fundraiser_purpose = ?
               WHERE id = ?`,
            )
            .bind(
              safeHttpUrl(readField(body.link, LIMITS.link)) || null,
              safeHttpUrl(readField(body.image_url ?? body.imageUrl, LIMITS.image_url)) || null,
              aiImage || null,
              headline,
              adLine,
              readField(body.layout, LIMITS.layout) || null,
              readField(body.prompt, LIMITS.prompt) || null,
              body.longer ? 1 : 0,
              tag,
              readField(body.fundraiser_platform ?? body.fundraiserPlatform, LIMITS.fundraiser_platform) || null,
              safeHttpUrl(readField(body.fundraiser_link ?? body.fundraiserLink, LIMITS.fundraiser_link)) || null,
              readField(body.fundraiser_line ?? body.fundraiserLine, LIMITS.fundraiser_line) || null,
              readField(body.fundraiser_goal ?? body.fundraiserGoal, LIMITS.fundraiser_goal) || null,
              readField(body.fundraiser_purpose ?? body.fundraiserPurpose, LIMITS.fundraiser_purpose) || null,
              existingSame.id,
            )
            .run();
          return Response.json({
            ok: true,
            id: existingSame.id,
            status: existingSame.status,
            plan: existingSame.plan,
            expected_amount_cents: existingSame.expected_amount_cents,
            updated: true,
          });
        }

        // Flood guard: one founder may hold at most MAX_PENDING_PER_FOUNDER
        // pending submissions. A single actor spamming the open intake
        // cannot fill D1 with junk rows; a real founder with a genuine
        // fifth pending ad is told plainly to wait for the earlier ones.
        const pendingCount = await db
          .prepare(
            "SELECT COUNT(*) AS n FROM submissions WHERE founder_key = ? AND status = 'pending'",
          )
          .bind(founderKey(email, businessName))
          .first<{ n: number }>();
        if (typeof pendingCount?.n === "number" && pendingCount.n >= MAX_PENDING_PER_FOUNDER) {
          return Response.json({ ok: false, error: "too-many-pending" }, { status: 429 });
        }

        // Founding price while founding slots remain, regular after that.
        // Regular starts with a $16 one-time admittance fee (then $6 a
        // month, collected by hand until Stripe is live) — so a $16 payment
        // is the valid regular admittance payment.
        const foundingUsed = await countFounding(db);
        const plan = foundingUsed < FOUNDING_LIMIT ? "founding" : "regular";
        const baseCents = plan === "founding" ? FOUNDING_PRICE_CENTS : REGULAR_ADMITTANCE_CENTS;
        const expectedAmountCents = baseCents + donateCents;

        const id =
          typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
            ? crypto.randomUUID()
            : `sub_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
        const now = new Date().toISOString();

        await db
          .prepare(
            `INSERT INTO submissions (
              id, founder_key, founder_email, business_name, business_name_norm,
              product, link, image_url, ai_image, headline, ad_line, layout, prompt,
              longer, tag, fundraiser_platform, fundraiser_link, fundraiser_line,
              fundraiser_goal, fundraiser_purpose, donate, donate_amount_cents,
              plan, expected_amount_cents, status, submitted_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          )
          .bind(
            id,
            founderKey(email, businessName),
            email || null,
            businessName,
            normalizeBusinessName(businessName),
            product,
            safeHttpUrl(readField(body.link, LIMITS.link)) || null,
            safeHttpUrl(readField(body.image_url ?? body.imageUrl, LIMITS.image_url)) || null,
            aiImage || null,
            headline,
            adLine,
            readField(body.layout, LIMITS.layout) || null,
            readField(body.prompt, LIMITS.prompt) || null,
            body.longer ? 1 : 0,
            tag,
            readField(body.fundraiser_platform ?? body.fundraiserPlatform, LIMITS.fundraiser_platform) || null,
            safeHttpUrl(readField(body.fundraiser_link ?? body.fundraiserLink, LIMITS.fundraiser_link)) || null,
            readField(body.fundraiser_line ?? body.fundraiserLine, LIMITS.fundraiser_line) || null,
            readField(body.fundraiser_goal ?? body.fundraiserGoal, LIMITS.fundraiser_goal) || null,
            readField(body.fundraiser_purpose ?? body.fundraiserPurpose, LIMITS.fundraiser_purpose) || null,
            donateCents > 0 ? 1 : 0,
            donateCents,
            plan,
            expectedAmountCents,
            "pending",
            now,
          )
          .run();

        // Pay-first flow, second half: the founder may already have paid
        // (to unlock the Ad Builder). If an UNUSED confirmed payment matches
        // this business name AND this exact amount, publish right now — the
        // payment was confirmed before the submit, so the payment-first rule
        // holds. The payment is marked used, so one payment publishes
        // exactly one listing. No match: the listing stays pending, and the
        // cron publishes it when the payment lands.
        const confirmed = await findUnusedConfirmedPayment(
          db,
          normalizeBusinessName(businessName),
          expectedAmountCents,
        );
        if (confirmed) {
          await db
            .prepare(
              `UPDATE submissions
               SET status = 'live', payment_ref = ?, payment_sender = ?, published_at = ?
               WHERE id = ? AND status = 'pending'`,
            )
            .bind(confirmed.payment_ref, confirmed.payment_sender || null, now, id)
            .run();
          await markPaymentUsed(db, confirmed.payment_ref, id);
          // Gap 1 — a regular listing's $16 admittance covers its first 30
          // days. Gap 6 — queue the founder's "you're live" email.
          if (plan === "regular") {
            await setBillingOnRegularPublish(
              db,
              founderKey(email, businessName),
              normalizeBusinessName(businessName),
              now,
            );
          }
          await queueFounderEmail(
            db,
            id,
            email || null,
            businessName,
            PAYMENT_CONFIRMED_MESSAGE,
            NEXT_STEPS_MESSAGE,
          );
          // The founder is on the site right now, so the confirmation is
          // shown in the page, not sent by email. The messages are the exact
          // payment-chain words, returned so the page can show them.
          return Response.json({
            ok: true,
            id,
            status: "live",
            plan,
            expected_amount_cents: expectedAmountCents,
            pay_url: "https://cash.app/$Jenovate",
            messages: {
              confirmation: PAYMENT_CONFIRMED_MESSAGE,
              next_steps: NEXT_STEPS_MESSAGE,
            },
          });
        }

        return Response.json({
          ok: true,
          id,
          status: "pending",
          plan,
          expected_amount_cents: expectedAmountCents,
          pay_url: "https://cash.app/$Jenovate",
        });
      },
    },
  },
});
