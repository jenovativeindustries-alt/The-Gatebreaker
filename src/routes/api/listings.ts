import { createFileRoute } from "@tanstack/react-router";

import { ensureSchema, getDb, listLive } from "~/lib/db-server";

// Live listings for the feed — only listings whose payment was confirmed.
// Pending submissions are never returned here, so they never appear in the
// feed. If no database is configured yet, this answers an empty list and the
// feed falls back to the static cards exactly as before.

export const Route = createFileRoute("/api/listings")({
  server: {
    handlers: {
      GET: async () => {
        const db = getDb();
        if (!db) return Response.json({ ok: true, listings: [] });
        try {
          await ensureSchema(db);
          return Response.json({ ok: true, listings: await listLive(db) });
        } catch {
          return Response.json({ ok: true, listings: [] });
        }
      },
    },
  },
});
