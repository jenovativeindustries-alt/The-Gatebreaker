import { createFileRoute } from "@tanstack/react-router";

type Enquiry = {
  name: string;
  email: string;
  product: string;
  link: string;
  pitch: string;
  fundraiserLink?: string;
  fundraiserLine?: string;
};

const LIMITS: Record<keyof Enquiry, number> = {
  name: 120,
  email: 200,
  product: 120,
  link: 300,
  pitch: 600,
  fundraiserLink: 300,
  fundraiserLine: 200,
};

function readField(value: unknown, max: number): string {
  return typeof value === "string" ? value.trim().slice(0, max) : "";
}

export const Route = createFileRoute("/api/enquiry")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        let body: Record<string, unknown>;
        try {
          body = (await request.json()) as Record<string, unknown>;
        } catch {
          return Response.json({ stored: false, error: "bad-json" }, { status: 400 });
        }

        const enquiry: Enquiry = {
          name: readField(body.name, LIMITS.name),
          email: readField(body.email, LIMITS.email),
          product: readField(body.product, LIMITS.product),
          link: readField(body.link, LIMITS.link),
          pitch: readField(body.pitch, LIMITS.pitch),
          fundraiserLink: readField(body.fundraiserLink, LIMITS.fundraiserLink),
          fundraiserLine: readField(body.fundraiserLine, LIMITS.fundraiserLine),
        };

        const complete =
          enquiry.name &&
          enquiry.email.includes("@") &&
          enquiry.product &&
          enquiry.link &&
          enquiry.pitch;

        if (!complete) {
          return Response.json({ stored: false, error: "incomplete" }, { status: 400 });
        }

        // Delivery, $0: if a free Formspree form exists under g8tebreaker@gmail.com,
        // set FORMSPREE_FORM_ID (e.g. in Cloudflare Workers env) and submissions go
        // straight to that inbox — 50 a month free, no card. Until then, return
        // not-configured and the browser falls back to opening an email to
        // g8tebreaker@gmail.com. Nothing is stored, nothing is pretended.
        // Formspree setup: formspree.io, sign up as g8tebreaker@gmail.com, create a
        // form, copy its ID — do not put the ID in the repo, set it as an env var.
        const formspreeId = process.env.FORMSPREE_FORM_ID;
        if (formspreeId) {
          try {
            const res = await fetch(`https://formspree.io/f/${formspreeId}`, {
              method: "POST",
              headers: { "Content-Type": "application/json", Accept: "application/json" },
              body: JSON.stringify({ ...enquiry, _replyto: enquiry.email }),
            });
            if (res.ok) return Response.json({ stored: true, via: "formspree" });
          } catch {
            // fall through to the mailto fallback below
          }
        }
        const databaseUrl = process.env.DATABASE_URL;
        if (!databaseUrl) {
          return Response.json({ stored: false, reason: "not-configured" });
        }

        try {
          const sql = new (globalThis as unknown as { Bun: { SQL: new (url: string) => any } }).Bun
            .SQL(databaseUrl);
          await sql`create table if not exists enquiries (
            id serial primary key,
            created_at timestamptz not null default now(),
            name text not null,
            email text not null,
            product text not null,
            link text not null,
            pitch text not null
          )`;
          await sql`insert into enquiries (name, email, product, link, pitch)
            values (${enquiry.name}, ${enquiry.email}, ${enquiry.product}, ${enquiry.link}, ${enquiry.pitch})`;
          await sql.close();
          return Response.json({ stored: true });
        } catch {
          return Response.json({ stored: false, reason: "write-failed" });
        }
      },
    },
  },
});
