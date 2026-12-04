import { createFileRoute } from "@tanstack/react-router";
import { env } from "cloudflare:workers";

import {
  PAINTS_PER_DAY_PER_BUSINESS,
  countPaintsToday,
  ensureSchema,
  findConfirmedPaymentByName,
  getDb,
  logPaint,
  normalizeBusinessName,
} from "~/lib/db-server";

// AI painting for the Gatebreaker Ad Builder — $0 on Cloudflare Workers AI.
// FLUX.1 schnell, ~57 images a day free on the 10,000-Neuron daily allowance
// (172.8 Neurons per 1024x1024 image at 4 steps), $0.0019 an image past that.
// No API key exists anywhere: the AI binding is authenticated by Cloudflare
// itself, so there is no secret to leak into the browser. Nothing is stored.
// The live paint call only works once the site is deployed on Cloudflare
// Workers — under local `vite dev` there is no AI binding, and the route
// answers "ai-not-configured" instead of pretending to paint.
//
// SECURITY: this route is NOT public. Painting is gated on a confirmed Cash
// App payment for the business name (checked in D1, the same table the Ad
// Builder gate reads), and capped at 10 paints per business name per day.
// Without that gate, any stranger could burn the whole free daily allowance
// and use the painter as free compute. The PUBLISH_TOKEN is deliberately NOT
// used here — the browser calls this route directly, and a token in client
// code would leak. The payment record is the credential.

type PaintRequest = {
  prompt: string;
  name: string;
  product: string;
  businessName: string;
};

const LIMITS: Record<keyof PaintRequest, number> = {
  prompt: 600,
  name: 120,
  product: 120,
  businessName: 120,
};

const MODEL = "@cf/black-forest-labs/flux-1-schnell";
const STEPS = 4;
const MAX_PAINT_CHARS = 1000;

function readField(value: unknown, max: number): string {
  return typeof value === "string" ? value.trim().slice(0, max) : "";
}

type AiBinding = {
  run: (model: string, inputs: Record<string, unknown>) => Promise<unknown>;
};

function getAi(): AiBinding | undefined {
  const e = env as unknown as Record<string, unknown> | undefined;
  const ai = e?.AI;
  if (ai && typeof (ai as AiBinding).run === "function") return ai as AiBinding;
  return undefined;
}

// Workers has no Buffer unless nodejs_compat is on — base64 without it.
function arrayBufferToBase64(buf: ArrayBuffer): string {
  const bytes = new Uint8Array(buf);
  let binary = "";
  const CHUNK = 0x8000;
  for (let i = 0; i < bytes.length; i += CHUNK) {
    binary += String.fromCharCode.apply(null, bytes.subarray(i, i + CHUNK) as unknown as number[]);
  }
  return btoa(binary);
}

async function streamToBase64(value: unknown): Promise<string | null> {
  if (value instanceof ReadableStream) {
    const buf = await new Response(value).arrayBuffer();
    return arrayBufferToBase64(buf);
  }
  if (value instanceof ArrayBuffer) return arrayBufferToBase64(value);
  if (value instanceof Uint8Array) return arrayBufferToBase64(value.buffer as ArrayBuffer);
  return null;
}

function looksLikeLimitError(message: string): boolean {
  return /limit|quota|exceed|daily|neuron|too many/i.test(message);
}

export const Route = createFileRoute("/api/generate-ad")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        // Reject absurdly large bodies before parsing — the prompt is at most
        // 600 chars, so a multi-megabyte body is abuse, not a paint request.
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

        const paint: PaintRequest = {
          prompt: readField(body.prompt, LIMITS.prompt),
          name: readField(body.name, LIMITS.name),
          product: readField(body.product, LIMITS.product),
          businessName: readField(body.business_name ?? body.name, LIMITS.businessName),
        };

        if (!paint.prompt) {
          return Response.json({ ok: false, error: "incomplete" }, { status: 400 });
        }

        // Pay-first gate, enforced server-side: painting is a paid-founder
        // tool, not a free public image generator. The business name must
        // have a confirmed Cash App payment in D1 (the same table the Ad
        // Builder gate checks). Without a payment, no paint — so a stranger
        // cannot burn the free daily Neuron allowance or use the painter as
        // free compute. The PUBLISH_TOKEN is NOT used here: the browser
        // client calls this route directly, and a token in client code
        // would leak. The payment record is the credential.
        const db = getDb();
        if (!db) {
          return Response.json({ ok: false, error: "ai-not-configured" }, { status: 503 });
        }
        await ensureSchema(db);
        const norm = normalizeBusinessName(paint.businessName);
        if (!norm) {
          return Response.json({ ok: false, error: "payment-required" }, { status: 402 });
        }
        const payment = await findConfirmedPaymentByName(db, norm);
        if (!payment) {
          return Response.json({ ok: false, error: "payment-required" }, { status: 402 });
        }

        // Daily cap per business name, so even a paying founder (or someone
        // who stole their business name) cannot flood the painter all day.
        const paintsToday = await countPaintsToday(db, norm);
        if (paintsToday >= PAINTS_PER_DAY_PER_BUSINESS) {
          return Response.json({ ok: false, error: "come-back-tomorrow" }, { status: 429 });
        }

        const ai = getAi();
        if (!ai) {
          // Not on Cloudflare Workers yet (local dev, or not deployed) — the AI
          // binding only exists there. Say so plainly; do not pretend to paint.
          return Response.json({ ok: false, error: "ai-not-configured" }, { status: 503 });
        }

        // Compose the image prompt server-side: the founder's words, plus the
        // business so the picture fits it, plus the Gatebreaker painted style.
        // The ad's headline is rendered as HTML text over the picture, so the
        // picture itself must carry no text — image models mangle lettering.
        const subject = [paint.product, paint.name].filter(Boolean).join(" — ");
        const fullPrompt = (
          (subject ? `${subject}. ` : "") +
          `${paint.prompt} Painted illustration, hand-painted storybook style, warm ink and paper tones with lime green accents, no text, no letters, no watermark, no logo.`
        ).slice(0, MAX_PAINT_CHARS);

        let result: unknown;
        try {
          result = await ai.run(MODEL, { prompt: fullPrompt, steps: STEPS });
        } catch (err) {
          const message = err instanceof Error ? err.message : String(err);
          // The free daily Neuron allowance is the backstop: once it is used up
          // the calls fail until midnight UTC and nothing is charged. The exact
          // live error wording is unverified until deploy — 429 or any
          // limit/quota wording is treated as "come back tomorrow".
          const status = (err as { status?: number })?.status;
          if (status === 429 || looksLikeLimitError(message)) {
            return Response.json({ ok: false, error: "come-back-tomorrow" }, { status: 429 });
          }
          return Response.json({ ok: false, error: "paint-failed" }, { status: 502 });
        }

        const base64 = await streamToBase64(result);
        if (!base64) {
          return Response.json({ ok: false, error: "paint-failed" }, { status: 502 });
        }

        // TODO (R2 storage — wire once the site is deployed on Cloudflare):
        // The painted image should live in Cloudflare R2, and its public URL
        // should go in the submission email to g8tebreaker@gmail.com, so Jen
        // gets the file instead of the founder having to attach it by hand.
        // Exact lines, once the bucket exists:
        //   1. Create the bucket: `wrangler r2 bucket create gatebreaker-ad-images`
        //   2. wrangler.jsonc — add:
        //        "r2_buckets": [{ "binding": "AD_IMAGES", "bucket_name": "gatebreaker-ad-images" }]
        //   3. Here, after base64 is built, add:
        //        const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
        //        const key = `ads/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.jpg`;
        //        await env.AD_IMAGES.put(key, bytes, { httpMetadata: { contentType: "image/jpeg" } });
        //      and return the public R2 URL in the JSON below instead of the
        //      data URL (public URL needs R2 public access or a Worker route
        //      that serves the object). Until then the image is returned to
        //      the preview as a data URL and the founder downloads it from
        //      there — nothing is faked, nothing is stored server-side.
        // Record the paint for the daily cap — after a successful paint only,
        // so a failed call does not eat the founder's allowance.
        await logPaint(db, norm);
        return Response.json({ ok: true, image: `data:image/jpeg;base64,${base64}` });
      },
    },
  },
});
