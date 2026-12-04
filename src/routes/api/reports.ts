import { createFileRoute } from "@tanstack/react-router";

import { env } from "cloudflare:workers";

import { ensureSchema, getDb, listOpenReports } from "~/lib/db-server";

// Open listing reports (Gap 5) — Jen / Muse only. A report never removes a
// listing on its own; Jen reads the open reports here and decides what to
// do. Token-gated with the same PUBLISH_TOKEN as the publish endpoints.

function getPublishToken(): string {
  const e = env as unknown as Record<string, unknown> | undefined;
  const fromEnv = typeof e?.PUBLISH_TOKEN === "string" ? (e.PUBLISH_TOKEN as string) : "";
  if (fromEnv) return fromEnv;
  const fromProcess =
    typeof process !== "undefined" ? process.env?.PUBLISH_TOKEN : undefined;
  return typeof fromProcess === "string" ? fromProcess : "";
}

export const Route = createFileRoute("/api/reports")({
  server: {
    handlers: {
      GET: async ({ request }) => {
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
        return Response.json({ ok: true, reports: await listOpenReports(db) });
      },
    },
  },
});
