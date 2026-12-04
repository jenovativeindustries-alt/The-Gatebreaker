# Gatebreaker

The Gatebreaker — a launch platform for new founders and creators. Show your work without paying the ad gate. The ad is the content.

**Live (paused, backup):** https://93a3e4c50d03c0d7e4a066f72e7ca97a.cto.site/ — paused Dec 2, 2026, when the free co.new credits ran out. Free credits return Dec 8, 2026.
**New home (free):** Cloudflare Workers, free plan, commercial use allowed. Deploy with `bun run build && wrangler deploy` after signing in to Cloudflare as **g8tebreaker@gmail.com** — no card, no payment.

## What it is

- Founding listing: **$19 one-time, first 200 only**
- Regular listing: **$6 a month**, after the first 200 — collected by hand until Stripe is live (Stripe needs the business registered + EIN)
- Watching / browsing the feed: **free**
- Contact / submissions: **g8tebreaker@gmail.com**
- Pay / donate: business Cash App — https://cash.app/$Jenovate

## What is built here (Prompts 1–9)

1. Plan — $19 + $6/month, both shown on the plan page.
2. Export — this repo is the exported code.
3. Get-listed form — submits to `/api/enquiry`. If a free Formspree form exists (create one at formspree.io as g8tebreaker@gmail.com, set `FORMSPREE_FORM_ID`), it delivers to g8tebreaker@gmail.com. Until then the form opens the founder's email to g8tebreaker@gmail.com — nothing is lost, nothing is stored elsewhere.
4. Real ad feed — real listings live in `src/data/listings.ts`, examples stay marked EXAMPLE, every card has a working click-through.
5. Publish — was published on cto.site; now moving to Cloudflare Workers.
6. Paying listing — pay-first by hand: submit → pay $19 via Cash App $Jenovate → Jen adds the card, marked real. No auto-publish.
7. Ad Builder — search the feed, build your own card (name, what you sell, product link, image link — no file upload, layout picker, prompt tool, headline/ad line, live preview, edit/regenerate, longer/smoother animation), share buttons (X / Facebook), fundraiser pinned to the top of every card (ad below, two separate clicks), fundraiser-page builder walkthrough (Ko-fi / GoFundMe, goal, what the money is for), Jen's "Help Break the Gates" fundraiser pinned to the top of the site to Cash App $Jenovate, optional checkout donate before paying. **No data, no cut, members only.** Security: links are checked, no file uploads are run, every field has a length limit.
8. "Gatebreaker" in clear readable text in the header and hero, logo kept (`public/gatebreaker-logo.png`).
9. Feed loops and shuffles, new listings first, interest picker, steady mix of every listing so nobody is hidden.

## Honest limits — $0

- The Ad Builder's prompt tool applies the founder's own words to painted templates with CSS animation. Live AI painting / animating a brand-new ad on demand needs paid AI credits somewhere — that is not in the $0 build.
- Stripe / $6-a-month auto-billing cannot go live until Jenovative Industries is registered, with an EIN. Cash App by hand is the interim.
- No free tool can guarantee a "complete spam + virus blocker". The site checks links, runs no uploads, and limits every field — that is the honest scope.
- A public repo + a live deploy gives a dated public timestamp that helps prove "I had this first". It does not legally stop someone copying the idea.

## Run it

```
bun install
bun run build
./node_modules/.bin/wrangler dev --port 4174   # local Cloudflare Workers dev server
```

Note: `serve.ts` / `bun run start` is the old Bun server and expects `dist/server/server.js`, which the Cloudflare Vite plugin no longer emits (it emits `dist/server/index.js`). Use `wrangler dev` locally and `wrangler deploy` live.

Deploy to Cloudflare Workers (free):

```
bun run deploy
```

Stack: Bun + Vite + TanStack Start (React 19), Tailwind CSS 4. Same code, same design, same pictures, same layout as the site Jen already saw — Cloudflare is where it lives, not a rebuild.
