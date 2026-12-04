THE GATEBREAKER — source code
=============================

This is the full source of The Gatebreaker site.

Stack: Bun + Vite + TanStack Start (React), Tailwind CSS.

Run it locally:
  1. Install Bun (https://bun.sh)
  2. In this folder:  bun install
  3. Build and serve:  bun run publish
     (serves the built site on http://localhost:3000)

Edit content:
  src/routes/index.tsx   — every section of the page (hero, the cost, the shelf/feed, get listed, footer)
  src/styles or index.css — brand tokens: near-black background, cream text, acid-lime accent
  public/                — images, favicon, social preview

Pricing on the site (owner-set):
  Founding listing  — $19 one-time, first 200 listings only
  Regular listing   — $6 / month, after the founding 200
  Watching / browsing is free.

Exported 2026-12-01. node_modules and build output are not included — `bun install` recreates them.
