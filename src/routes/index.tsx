import { createFileRoute } from "@tanstack/react-router";
import { createServerFn } from "@tanstack/react-start";
import { useEffect, useMemo, useRef, useState } from "react";

import { ALL_LISTINGS, PINNED_LISTINGS, TAGS, type Listing } from "~/data/listings";
import {
  addNote,
  getMine,
  getStats,
  loadStore,
  setSkipped,
  setVote,
  slugify,
  undoSkip,
  type FeedbackStore,
} from "~/lib/feedback";

// Live listings from D1 — only ads whose payment was confirmed. The loader
// runs on the server; the database module is reached through a dynamic import
// inside the server function so `cloudflare:workers` never enters the client
// bundle. If the database is not configured, or anything fails, this answers
// an empty list and the feed falls back to the static cards exactly as before.
const fetchLiveListings = createServerFn({ method: "GET" }).handler(async () => {
  try {
    const dbServer = await import("~/lib/db-server");
    const db = dbServer.getDb();
    if (!db) return [] as Listing[];
    await dbServer.ensureSchema(db);
    return await dbServer.listLive(db);
  } catch {
    return [] as Listing[];
  }
});

export const Route = createFileRoute("/")({
  component: Home,
  loader: async () => ({ liveListings: await fetchLiveListings() }),
});

const NAV = [
  { label: "The cost", href: "#cost" },
  { label: "Ad Builder", href: "#ad-builder" },
  { label: "Fundraiser", href: "#fundraiser" },
  { label: "The shelf", href: "#showcase" },
  { label: "Get listed", href: "#get-listed" },
  { label: "My listings", href: "#my-listings" },
];

const CASH_APP_URL = "https://cash.app/$Jenovate";
const GATEBREAKER_EMAIL = "g8tebreaker@gmail.com";
const FORMSPREE_NOTE =
  "Formspree (free, 50 submissions a month) is the next step for automatic delivery: create a free form at formspree.io under g8tebreaker@gmail.com, then set FORMSPREE_FORM_ID. Until then the form opens your email to g8tebreaker@gmail.com — nothing is lost, nothing is stored.";

function shuffle<T>(arr: T[]): T[] {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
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

// Server-side analytics (Gap 3) — fire-and-forget. Only real D1 listings
// carry an id, so example cards never send anything. A view is recorded
// once per card per browser session; clicks and votes fire on the action.
// If the call fails, nothing breaks — the card still works.
async function trackEvent(
  listingId: string | undefined,
  event: "view" | "click" | "yay" | "nay" | "skip" | "note",
  note?: string,
): Promise<void> {
  if (!listingId) return;
  try {
    await fetch("/api/track", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ listing_id: listingId, event, note }),
    });
  } catch {
    /* analytics never breaks the card */
  }
}

const COSTS = [
  {
    name: "Google Ads",
    detail: "Average cost per click, all industries",
    price: "$5.26",
    unit: "per click",
    source: "WordStream — Google Ads Benchmarks 2025",
    href: "https://www.wordstream.com/blog/google-ads-benchmarks-2025",
  },
  {
    name: "Facebook ads",
    detail: "Average cost per click, traffic campaigns",
    price: "$0.83",
    unit: "per click",
    source: "WordStream — Facebook Ads Benchmarks",
    href: "https://www.wordstream.com/blog/facebook-ads-benchmarks",
  },
  {
    name: "Uneed",
    detail: "Launch platform — Pro, billed yearly",
    price: "$139",
    unit: "per year",
    source: "uneed.best/pricing",
    href: "https://www.uneed.best/pricing",
  },
  {
    name: "Uneed",
    detail: "Launch platform — pick your launch date",
    price: "$39.99",
    unit: "per launch",
    source: "uneed.best/pricing",
    href: "https://www.uneed.best/pricing",
  },
];

// Listings now live in src/data/listings.ts — real listings first, examples marked EXAMPLE.
// Nothing here changed in look: same cards, same colours, same layout.

function Home() {
  const { liveListings } = Route.useLoaderData();
  return (
    <div id="top" className="min-h-dvh bg-ink">
      <Header />
      <main>
        <Hero />
        <HowTo />
        <Mission />
        <Cost />
        <Faq />
        <AdBuilder />
        <Showcase liveListings={liveListings} />
        <GetListed />
        <FounderDashboard />
      </main>
      <Footer />
    </div>
  );
}

function ShareButtons({ item }: { item: Listing }) {
  const text = `${item.name} — ${item.line} — on Gatebreaker`;
  const productUrl = item.link ? safeHttpUrl(item.link) : "";
  const shareText = encodeURIComponent(text);
  const shareUrl = encodeURIComponent(productUrl || "https://gatebreaker.example/");
  return (
    <div className="flex flex-wrap items-center gap-3">
      <a
        href={`https://twitter.com/intent/tweet?text=${shareText}&url=${shareUrl}`}
        target="_blank"
        rel="noopener noreferrer"
        className="label text-paper underline decoration-paper/20 underline-offset-4 transition hover:text-lime"
      >
        Share on X
      </a>
      <a
        href={`https://www.facebook.com/sharer/sharer.php?u=${shareUrl}`}
        target="_blank"
        rel="noopener noreferrer"
        className="label text-paper underline decoration-paper/20 underline-offset-4 transition hover:text-lime"
      >
        Share on Facebook
      </a>
      {productUrl && (
        <a
          href={productUrl}
          target="_blank"
          rel="noopener noreferrer"
          onClick={() => void trackEvent(item.id, "click")}
          className="label text-paper underline decoration-paper/20 underline-offset-4 transition hover:text-lime"
        >
          Visit product
        </a>
      )}
    </div>
  );
}

function ListingCard({ item, index }: { item: Listing; index: number }) {
  const productUrl = item.link ? safeHttpUrl(item.link) : "";
  const fundraiserUrl = item.fundraiserLink ? safeHttpUrl(item.fundraiserLink) : "";

  // Viewer feedback — Skip, Yay/Nay, and "What did you think of this ad?"
  // Votes and notes live in the visitor's own browser (localStorage) until a
  // backend exists, so the counts below are per-browser for now. State loads
  // in an effect so the server render stays stable.
  const slug = slugify(item.name);
  const [store, setStore] = useState<FeedbackStore>({ stats: {}, mine: {} });
  const [note, setNote] = useState("");
  const [noteSent, setNoteSent] = useState(false);
  const seenAt = useRef(0);
  // Server-side totals (Gap 3) — views and clicks across all visitors, so
  // the founder sees true totals, not one browser's counts. Only real
  // listings (with a D1 id) have them; example cards show nothing here.
  const [serverStats, setServerStats] = useState<null | { views: number; clicks: number }>(null);
  // Report this ad (Gap 5) — a visitor flags a listing for Jen to review.
  const [reportOpen, setReportOpen] = useState(false);
  const [reportReason, setReportReason] = useState("spam");
  const [reportNote, setReportNote] = useState("");
  const [reportSent, setReportSent] = useState(false);

  useEffect(() => {
    seenAt.current = Date.now();
    setStore(loadStore());
    // One view per card per browser session, server-side. Then fetch the
    // true totals so the card can show them.
    if (item.id) {
      try {
        const seenKey = `gatebreaker-seen-${item.id}`;
        if (!sessionStorage.getItem(seenKey)) {
          sessionStorage.setItem(seenKey, "1");
          void trackEvent(item.id, "view");
        }
      } catch {
        /* session storage off — the view just isn't counted */
      }
      fetch(`/api/track?listing_id=${encodeURIComponent(item.id)}`)
        .then((r) => r.json())
        .then((d) => {
          if (d?.ok && d.stats) setServerStats({ views: d.stats.views ?? 0, clicks: d.stats.clicks ?? 0 });
        })
        .catch(() => {
          /* stats never break the card */
        });
    }
  }, []);

  const stats = getStats(store, slug);
  const mine = getMine(store, slug);

  function onVote(vote: "yay" | "nay") {
    setStore((s) => setVote(s, slug, vote));
    void trackEvent(item.id, vote);
  }

  function onSkip() {
    // "After a little bit" = the card was in front of the viewer for at least
    // 3 seconds before they skipped it, not flicked past at once.
    const afterListen = Date.now() - (seenAt.current || Date.now()) >= 3000;
    setStore((s) => setSkipped(s, slug, afterListen));
    if (afterListen) void trackEvent(item.id, "skip");
  }

  function onUndoSkip() {
    setStore((s) => undoSkip(s, slug));
  }

  function onNoteSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!note.trim()) return;
    setStore((s) => addNote(s, slug, note));
    void trackEvent(item.id, "note", note);
    setNote("");
    setNoteSent(true);
  }

  async function onReportSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    try {
      const res = await fetch("/api/report-listing", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          submission_id: item.id || "",
          business_name: item.name,
          reason: reportReason,
          note: reportNote,
        }),
      });
      if (res.ok) {
        setReportSent(true);
        setReportOpen(false);
      }
    } catch {
      /* the report just doesn't go through — the card still works */
    }
  }

  if (mine.skipped) {
    return (
      <article className="group relative flex min-h-[12rem] flex-col justify-center bg-ink p-6 transition-colors duration-300 hover:bg-paper/10 sm:min-h-[17rem] sm:p-7">
        <p className="label text-paper">Skipped — {item.name}</p>
        <button
          type="button"
          onClick={onUndoSkip}
          className="label mt-4 text-left text-lime underline decoration-lime/40 underline-offset-4 transition hover:text-paper"
        >
          Show it again
        </button>
      </article>
    );
  }

  return (
    <article className="group relative flex min-h-[12rem] flex-col justify-between bg-ink p-6 transition-colors duration-300 hover:bg-paper/10 sm:min-h-[17rem] sm:p-7">
      {fundraiserUrl && (
        <div className="mb-5 border border-lime/40 bg-[rgba(200,247,81,0.06)] px-4 py-3">
          <p className="label text-lime/80">Fundraiser — pinned to the top of this card</p>
          <p className="mt-2 text-[0.97rem] leading-relaxed text-paper">
            {item.fundraiserLine || "Support this founder directly."}
          </p>
          {item.fundraiserGoal && (
            <p className="mt-1.5 text-[0.97rem] leading-relaxed text-paper">
              Goal — {item.fundraiserGoal}
            </p>
          )}
          {item.fundraiserPurpose && (
            <p className="mt-1.5 text-[0.97rem] leading-relaxed text-paper">
              {item.fundraiserPurpose}
            </p>
          )}
          <a
            href={fundraiserUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="label mt-3 inline-block text-lime underline decoration-lime/40 underline-offset-4 hover:text-paper"
          >
            Donate to this fundraiser
          </a>
        </div>
      )}
      <div className="flex items-start justify-between gap-4">
        <span className="label text-paper">{String(index + 1).padStart(2, "0")}</span>
        <span className="label text-paper">{item.real ? "Real listing" : "Example"}</span>
      </div>
      <div className="mt-12">
        <h3 className="font-display text-[1.35rem] font-semibold tracking-[-0.025em] text-paper">
          {productUrl ? (
            <a
              href={productUrl}
              target="_blank"
              rel="noopener noreferrer"
              onClick={() => void trackEvent(item.id, "click")}
              className="transition hover:text-lime"
            >
              {item.name}
            </a>
          ) : (
            item.name
          )}
        </h3>
        <p className="mt-2.5 max-w-[26ch] text-[1rem] leading-relaxed text-paper">{item.line}</p>
      </div>
      <div className="mt-8 flex items-center justify-between border-t border-paper/15 pt-4">
        <span className="label text-paper">{item.tag}</span>
        <span aria-hidden className="h-px w-6 bg-lime/0 transition-all duration-300 group-hover:w-10 group-hover:bg-lime/70" />
      </div>
      <div className="mt-5">
        <ShareButtons item={item} />
      </div>

      {/* Viewer feedback — Skip, Yay/Nay, founder counts, "What did you think?" */}
      <div className="mt-6 border-t border-paper/15 pt-5">
        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            aria-pressed={mine.vote === "yay"}
            onClick={() => onVote("yay")}
            className={`label rounded-full border px-4 py-2.5 transition ${mine.vote === "yay" ? "border-lime bg-lime text-[#08090a]" : "border-paper/20 text-paper hover:border-lime/60 hover:text-lime"}`}
          >
            Yay — like it
          </button>
          <button
            type="button"
            aria-pressed={mine.vote === "nay"}
            onClick={() => onVote("nay")}
            className={`label rounded-full border px-4 py-2.5 transition ${mine.vote === "nay" ? "border-lime bg-lime text-[#08090a]" : "border-paper/20 text-paper hover:border-lime/60 hover:text-lime"}`}
          >
            Nay — pass
          </button>
          <button
            type="button"
            onClick={onSkip}
            className="label ml-auto rounded-full border border-paper/20 px-4 py-2.5 text-paper transition hover:border-lime/60 hover:text-lime"
          >
            Skip this ad
          </button>
        </div>

        <p className="mt-4 text-[0.95rem] leading-relaxed text-paper">
          Founder feedback — Yay {stats.yay} · Nay {stats.nay} · Skipped after a listen {stats.skip} · Notes {stats.notes.length}
        </p>

        <form onSubmit={onNoteSubmit} className="mt-4">
          <label htmlFor={`feedback-${slug}`} className="label text-paper">
            What did you think of this ad?
          </label>
          <input
            id={`feedback-${slug}`}
            value={note}
            onChange={(e) => setNote(e.target.value.slice(0, 300))}
            placeholder="Say what you thought…"
            className="field mt-1"
          />
          <button
            type="submit"
            className="label mt-3 rounded-full border border-paper/20 px-4 py-2.5 text-paper transition hover:border-lime/60 hover:text-lime"
          >
            Send feedback
          </button>
        </form>
        {noteSent && (
          <p className="mt-3 text-[0.95rem] text-lime/80">Thanks — your note is saved on this device.</p>
        )}
        {stats.notes.length > 0 && (
          <ul className="mt-3 flex flex-col gap-2">
            {stats.notes.map((n, i) => (
              <li key={i} className="text-[0.97rem] leading-relaxed text-paper">
                &ldquo;{n}&rdquo;
              </li>
            ))}
          </ul>
        )}
        <p className="mt-4 text-[0.9rem] leading-relaxed text-paper">
          Votes and notes live in this browser for now — nothing is sent anywhere, no account
          needed. True totals across all visitors come when the database step lands.
        </p>
        {serverStats && (
          <p className="mt-3 text-[0.95rem] leading-relaxed text-paper">
            Seen by {serverStats.views} visitor{serverStats.views === 1 ? "" : "s"} ·{" "}
            {serverStats.clicks} click{serverStats.clicks === 1 ? "" : "s"} to the product.
          </p>
        )}
      </div>

      {/* Report this ad (Gap 5) — a visitor flags a listing for Jen to review.
          A report never takes the listing down on its own; it only flags it. */}
      <div className="mt-6 border-t border-paper/15 pt-5">
        {!reportSent ? (
          reportOpen ? (
            <form onSubmit={onReportSubmit}>
              <label htmlFor={`report-${slug}`} className="label text-paper">
                Report this ad — what is wrong with it?
              </label>
              <select
                id={`report-${slug}`}
                value={reportReason}
                onChange={(e) => setReportReason(e.target.value)}
                className="field mt-3 bg-ink"
              >
                <option value="spam">Spam</option>
                <option value="scam">Scam</option>
                <option value="broken-link">Broken link</option>
                <option value="wrong-content">Wrong content — not what it claims to be</option>
                <option value="other">Something else</option>
              </select>
              <input
                value={reportNote}
                onChange={(e) => setReportNote(e.target.value.slice(0, 500))}
                placeholder="Say a little more if you want (optional)…"
                className="field mt-3"
              />
              <div className="mt-3 flex flex-wrap gap-3">
                <button
                  type="submit"
                  className="label rounded-full border border-paper/20 px-4 py-2.5 text-paper transition hover:border-lime/60 hover:text-lime"
                >
                  Send report
                </button>
                <button
                  type="button"
                  onClick={() => setReportOpen(false)}
                  className="label text-paper transition hover:text-lime"
                >
                  Never mind
                </button>
              </div>
            </form>
          ) : (
            <button
              type="button"
              onClick={() => setReportOpen(true)}
              className="label text-paper transition hover:text-lime"
            >
              Report this ad
            </button>
          )
        ) : (
          <p className="text-[0.95rem] text-lime/80">Thanks — your report is in. Jen reviews it.</p>
        )}
      </div>
    </article>
  );
}

function Wordmark({ className = "" }: { className?: string }) {
  return (
    <span
      className={`font-display font-extrabold uppercase leading-none tracking-[-0.02em] ${className}`}
    >
      Gatebreaker
    </span>
  );
}

/* Light / dark mode switch. The visitor's choice, saved in localStorage.
   The theme itself is set before first paint by the inline script in
   __root.tsx; this only flips it and remembers the choice. */
function ThemeToggle() {
  const [theme, setTheme] = useState<"light" | "dark">("dark");
  useEffect(() => {
    const t = document.documentElement.getAttribute("data-theme");
    if (t === "light" || t === "dark") setTheme(t);
  }, []);
  const toggle = () => {
    const next = theme === "dark" ? "light" : "dark";
    document.documentElement.setAttribute("data-theme", next);
    try {
      localStorage.setItem("gatebreaker-theme", next);
    } catch {
      /* private mode — the choice just doesn't stick */
    }
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute("content", next === "light" ? "#ece6db" : "#08090a");
    setTheme(next);
  };
  return (
    <button
      type="button"
      onClick={toggle}
      aria-label={theme === "dark" ? "Switch to light mode" : "Switch to dark mode"}
      className="label flex items-center gap-2 rounded-full border border-paper/20 px-4 py-2.5 text-paper transition hover:border-lime/60 hover:text-lime"
    >
      {theme === "dark" ? (
        <>
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" className="size-3.5" aria-hidden="true">
            <circle cx="12" cy="12" r="4" />
            <path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41" />
          </svg>
          Light
        </>
      ) : (
        <>
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="size-3.5" aria-hidden="true">
            <path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z" />
          </svg>
          Dark
        </>
      )}
    </button>
  );
}

function Header() {
  return (
    <header className="fixed inset-x-0 top-0 z-50 border-b border-paper/15 bg-ink/75 backdrop-blur-md">
      <div className="mx-auto flex max-w-[1240px] items-center justify-between px-5 py-4 sm:px-8">
        <a href="#top" className="group flex items-center gap-3" aria-label="Gatebreaker, top">
          <img src="/gatebreaker-logo.png" alt="Gatebreaker logo — the word as a gate breaking open" className="size-8 rounded-sm object-cover" />
          <span className="block size-[5px] rounded-full bg-lime shadow-[0_0_12px_2px_rgba(200,247,81,0.5)]" />
          <Wordmark className="text-[13px] tracking-[0.3em] text-paper transition group-hover:text-paper" />
        </a>
        <nav className="hidden items-center gap-9 md:flex">
          {NAV.map((item) => (
            <a
              key={item.href}
              href={item.href}
              className={`label transition hover:text-paper ${item.href === "#fundraiser" ? "text-gold" : "text-paper"}`}
            >
              {item.label}
            </a>
          ))}
        </nav>
        <div className="flex items-center gap-3">
          <ThemeToggle />
          <a
            href="#get-listed"
            className="label rounded-full border border-paper/20 px-4 py-2.5 text-paper transition hover:border-lime/60 hover:text-lime md:hidden"
          >
            Get listed
          </a>
        </div>
      </div>
    </header>
  );
}

function Hero() {
  return (
    <section className="relative isolate flex min-h-[100svh] flex-col justify-between overflow-hidden pb-8 pt-24 sm:pb-10 sm:pt-28">
      <img
        src="/hero.png"
        alt=""
        aria-hidden
        className="pointer-events-none absolute inset-0 -z-20 size-full object-cover object-[64%_50%] opacity-80"
      />
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 -z-10 hero-scrim-x"
      />
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 -z-10 hero-scrim-y"
      />

      <div className="mx-auto w-full max-w-[1240px] px-5 sm:px-8">
        <div className="flex items-start justify-between gap-6 border-b border-paper/15 pb-5">
          <p className="label flex items-center gap-2.5 text-paper">
            <span className="size-1 rounded-full bg-lime" />
            Founding class — open
          </p>
          <p className="label hidden text-right text-paper sm:block">
            A launch platform for founders &amp; creators
          </p>
        </div>
      </div>

      <div className="mx-auto w-full max-w-[1240px] px-5 sm:px-8">
        <div className="relative isolate">
          <div aria-hidden className="pointer-events-none absolute inset-x-0 top-[58%] z-0">
            <div className="hairline-lime draw h-px w-full shadow-[0_0_14px_rgba(200,247,81,0.35)]" />
            <div className="glint absolute left-[54%] top-1/2 size-[3px] -translate-x-1/2 -translate-y-1/2 rounded-full bg-lime shadow-[0_0_20px_5px_rgba(200,247,81,0.45)]" />
          </div>
          <h1 className="rise relative z-10">
            <span className="sr-only">The Gatebreaker</span>
            <svg
              viewBox="0 0 1000 150"
              className="block w-full"
              aria-hidden="true"
              focusable="false"
            >
              <text
                x="1000"
                y="34"
                textAnchor="end"
                fill="currentColor"
                className="text-paper"
                style={{
                  fontFamily: "var(--font-display)",
                  fontWeight: 800,
                  fontSize: "42px",
                  letterSpacing: "-0.01em",
                }}
              >
                THE
              </text>
              <text
                x="0"
                y="140"
                textLength="1000"
                lengthAdjust="spacing"
                fill="currentColor"
                className="text-paper"
                style={{
                  fontFamily: "var(--font-display)",
                  fontWeight: 800,
                  fontSize: "134px",
                  letterSpacing: "-0.05em",
                }}
              >
                GATEBREAKER
              </text>
            </svg>
          </h1>
          <p className="mt-4 font-display text-[clamp(1.1rem,2.4vw,1.5rem)] font-bold uppercase tracking-[0.08em] text-paper">
            Gatebreaker for Founders
          </p>
          <p className="mt-2 max-w-[52ch] text-[1rem] leading-relaxed text-paper">
            The ad is the content. An ad platform and a fundraiser platform — the platform.
          </p>
        </div>

        <div className="mt-12 grid gap-10 border-t border-paper/15 pt-10 sm:mt-14 md:grid-cols-12 md:gap-8">
          <p className="md:col-span-7 md:pr-10">
            <span className="block font-display text-[clamp(1.35rem,3.2vw,2.05rem)] font-medium leading-[1.2] tracking-[-0.025em] text-paper">
              Launch and show your product
              <span className="text-lime"> without paying the ad gate.</span>
            </span>
          </p>
          <div className="flex flex-col gap-7 md:col-span-5">
            <p className="max-w-[42ch] text-[1.1rem] leading-relaxed text-paper">
              Same quality as the big launch platforms, at a fraction of their price. One listing,
              real people browsing, no ad budget standing between your work and the people who
              would love it.
            </p>
            <div className="flex flex-wrap items-center gap-3">
              <a
                href="#get-listed"
                className="label rounded-full bg-lime px-6 py-4 text-[#08090a] transition hover:bg-[#d6ff6a]"
              >
                Get listed
              </a>
              <a
                href="#cost"
                className="label rounded-full border border-paper/20 px-6 py-4 text-paper transition hover:border-paper/45 hover:text-paper"
              >
                See what the gate costs
              </a>
            </div>
          </div>
        </div>
      </div>

      <div className="mx-auto mt-14 w-full max-w-[1240px] px-5 sm:px-8">
        <ul className="grid gap-4 border-t border-paper/15 pt-6 sm:grid-cols-3 sm:gap-8">
          {[
            "No ad spend to be seen",
            "Built for founders and creators",
            "Founding listing $19 once, for life — first 200 only",
          ].map((item, i) => (
            <li key={item} className="label flex items-baseline gap-3 text-paper">
              <span className="text-paper">{String(i + 1).padStart(2, "0")}</span>
              <span>{item}</span>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

function HowTo() {
  const steps = [
    {
      title: "Build your ad",
      body: "Pay first to unlock the Ad Builder — $19 once, for life, for a founding listing (first 200); after the first 200, a $16 one-time admittance fee, then $6 a month — then describe your ad in your own words and press Make my ad. The AI paints it — 3 paints per ad, free.",
      href: "#ad-builder",
      link: "Ad Builder",
    },
    {
      title: "Add your fundraiser",
      body: "In the Ad Builder, open Fundraiser at the top of the form, pick Ko-fi or GoFundMe, paste your link, and set your goal.",
      href: "#fundraiser",
      link: "Fundraiser",
    },
    {
      title: "Get listed",
      body: "Submit your ad — from the builder, or from Get listed if you built it elsewhere. Once your payment is confirmed, your ad goes live automatically.",
      href: "#get-listed",
      link: "Get listed",
    },
    {
      title: "Share it",
      body: "Your card goes on The shelf with your fundraiser pinned to the top of it. Share it from the card — X, Facebook, or the product link.",
      href: "#showcase",
      link: "The shelf",
    },
  ];
  return (
    <section className="border-t border-paper/15">
      <div className="mx-auto max-w-[1240px] px-5 py-16 sm:px-8">
        <div className="border border-indigo-soft/40 bg-indigo-soft/10 px-5 py-8 sm:px-8">
          <p className="label text-indigo-soft">How to use Gatebreaker</p>
          <ol className="mt-7 grid gap-7 sm:grid-cols-2 lg:grid-cols-4">
            {steps.map((step, i) => (
              <li key={step.title} className="flex flex-col gap-3">
                <span className="label text-indigo-soft">{String(i + 1).padStart(2, "0")}</span>
                <a
                  href={step.href}
                  className="font-display text-lg font-semibold tracking-[-0.015em] text-paper underline decoration-indigo-soft/40 underline-offset-4 transition hover:text-indigo-soft"
                >
                  {step.title}
                </a>
                <p className="text-[1rem] leading-relaxed text-paper">{step.body}</p>
              </li>
            ))}
          </ol>
        </div>
      </div>
    </section>
  );
}

function Eyebrow({ index, children }: { index: string; children: string }) {
  return (
    <p className="label flex items-baseline gap-3 text-paper">
      <span className="text-lime/70">{index}</span>
      <span>{children}</span>
    </p>
  );
}

function Mission() {
  return (
    <section className="border-t border-paper/15">
      <div className="mx-auto max-w-[1240px] px-5 py-24 sm:px-8 sm:py-32">
        <div className="grid gap-12 md:grid-cols-12 md:gap-8">
          <div className="md:col-span-4">
            <Eyebrow index="00">Why this exists</Eyebrow>
          </div>
          <div className="md:col-span-8">
            <h2 className="max-w-[22ch] font-display text-[clamp(1.85rem,4.4vw,3.15rem)] font-semibold leading-[1.04] tracking-[-0.035em] text-paper">
              The gate was never about talent. It was about budget.
            </h2>
            <div className="mt-10 grid gap-6 sm:grid-cols-2 sm:gap-10">
              <p className="text-[1.1rem] leading-[1.75] text-paper">
                Every new founder meets the same wall. To be seen, you pay: ad auctions, launch-day
                upvotes, a platform&rsquo;s idea of reach. Priced per click, priced per year, priced
                by whoever already owns the audience.
              </p>
              <p className="text-[1.1rem] leading-[1.75] text-paper">
                The Gatebreaker is the other door. A place to create, list and show off your app or
                product, where being seen costs what a new founder can actually carry — not what an
                auction says your attention is worth.
              </p>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

function Cost() {
  return (
    <section id="cost" className="scroll-mt-20 border-t border-paper/15">
      <div className="mx-auto max-w-[1240px] px-5 py-24 sm:px-8 sm:py-32">
        <div className="grid gap-10 md:grid-cols-12 md:gap-8">
          <div className="md:col-span-4">
            <Eyebrow index="01">The cost</Eyebrow>
          </div>
          <div className="md:col-span-8">
            <h2 className="font-display text-[clamp(1.85rem,4.4vw,3.15rem)] font-semibold leading-[1.04] tracking-[-0.035em]">
              What the gate actually costs
            </h2>
            <p className="mt-6 max-w-[56ch] text-[1.1rem] leading-[1.75] text-paper">
              Published prices, read off the vendors&rsquo; own pages on 1 December 2026. Nothing
              here is estimated, rounded or invented — every figure links to where it was published.
            </p>
          </div>
        </div>

        <div className="mt-16 border-b border-paper/15">
          {COSTS.map((row) => (
            <div
              key={row.name + row.detail}
              className="grid grid-cols-1 gap-3 border-t border-paper/15 py-7 sm:grid-cols-12 sm:items-baseline sm:gap-6 sm:py-8"
            >
              <div className="sm:col-span-5">
                <h3 className="font-display text-lg font-semibold tracking-[-0.015em] text-paper">
                  {row.name}
                </h3>
                <p className="mt-1.5 text-[0.95rem] leading-snug text-paper">{row.detail}</p>
              </div>
              <div className="sm:col-span-4 sm:text-right">
                <p className="font-display text-[1.6rem] font-semibold leading-none tracking-[-0.03em] tabular-nums text-paper">
                  {row.price}
                </p>
                <p className="label mt-2.5 text-paper">{row.unit}</p>
              </div>
              <div className="sm:col-span-3 sm:text-right">
                <a
                  href={row.href}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="label inline-block text-paper underline decoration-paper/20 underline-offset-4 transition hover:text-paper hover:decoration-paper/50"
                >
                  {row.source}
                </a>
              </div>
            </div>
          ))}

          <div className="relative border-t border-lime/40 bg-[linear-gradient(90deg,rgba(200,247,81,0.055)_0%,rgba(200,247,81,0.015)_55%,transparent_100%)] py-8 sm:py-9">
            <div aria-hidden className="hairline-lime absolute inset-x-0 top-0 h-px" />
            <div className="grid grid-cols-1 gap-7 sm:grid-cols-12 sm:items-start sm:gap-6">
              <div className="sm:col-span-4">
                <h3 className="font-display text-lg font-semibold tracking-[-0.015em] text-paper">
                  The Gatebreaker
                </h3>
                <p className="mt-1.5 text-[0.95rem] leading-snug text-paper">
                  Two ways to get listed. Free to browse either way.
                </p>
              </div>
              <div className="grid gap-6 sm:col-span-5 sm:grid-cols-2 sm:gap-4">
                <div>
                  <p className="font-display text-[1.35rem] font-semibold leading-none tracking-[-0.03em] text-lime sm:text-[1.6rem]">
                    $19 <span className="text-[1rem] font-medium tracking-normal text-lime/70">one-time, for life</span>
                  </p>
                  <p className="label mt-2.5 text-lime/60">Founding listing &mdash; first 200 only</p>
                </div>
                <div>
                  <p className="font-display text-[1.35rem] font-semibold leading-none tracking-[-0.03em] text-lime sm:text-[1.6rem]">
                    $16 <span className="text-[1rem] font-medium tracking-normal text-lime/70">one-time admittance</span>
                  </p>
                  <p className="label mt-2.5 text-lime/50">Regular listing &mdash; after the 200, then $6 / month</p>
                  <p className="label mt-2.5 text-paper">Cancel anytime &mdash; email us and we will take your listing down. No hassle.</p>
                  <p className="label mt-2.5 text-paper">If your $6 a month is late, your listings pause until you pay. Pay and they go back up right away.</p>
                </div>
              </div>
              <div className="sm:col-span-3 sm:text-right">
                <span className="label text-paper">This page</span>
              </div>
            </div>
          </div>
        </div>

        <div className="mt-10 grid gap-5 sm:grid-cols-2 sm:gap-10">
          <p className="text-[0.92rem] leading-relaxed text-paper">
            Checked 1 December 2026. Vendors change prices without notice — follow the source before
            you budget. Averages are the vendors&rsquo; own published benchmarks, not quotes for your
            product.
          </p>
          <p className="text-[0.92rem] leading-relaxed text-paper">
            The arithmetic, not a promise: 1,000 clicks at $5.26 is $5,260 spent before a single
            person knows your name.
          </p>
        </div>
      </div>
    </section>
  );
}

const FAQS: { q: string; a: string }[] = [
  {
    q: "Once I pay the $19, do I pay anything else?",
    a: "No. The $19 founding listing is yours for life. No monthly fee, no renewal, no hidden charges.",
  },
  {
    q: "What happens after the first 200 founders?",
    a: "After the first 200 founding listings, a new listing starts with a $16 one-time admittance fee, then $6 a month.",
  },
  {
    q: "What do I get when I list?",
    a: "Your product gets a listing card on The Shelf where people browse and watch, plus the Ad Builder to make your own ad and the option to add a fundraiser to your card.",
  },
  {
    q: "How do I pay?",
    a: "Pay through Cash App to $Jenovate. Put your business name in the note so we know it is you. Once the payment lands, your listing goes live.",
  },
  {
    q: "When does my listing go live?",
    a: "As soon as your payment is confirmed. We check Cash App every few minutes, and your listing publishes automatically once it lands.",
  },
  {
    q: "Is watching free?",
    a: "Yes. Watching is free. You only pay to list and build.",
  },
  {
    q: "Do you take a cut of my sales?",
    a: "No. It is a flat fee. We do not take a percentage of anything you sell.",
  },
  {
    q: "How many ads can I list?",
    a: "One ad per product, up to three products per listing. Each ad can have up to three AI-painted images. Extra ads beyond three are $5 each.",
  },
  {
    q: "What is the Ad Builder?",
    a: "It lets you build your own ad card — your words, your pictures, your link — and paint it with AI. It unlocks after your payment is confirmed.",
  },
  {
    q: "Can I add a fundraiser to my listing?",
    a: "Yes. You can add a fundraiser to your own card, and Gatebreaker's own fundraiser is pinned at the top of the feed.",
  },
  {
    q: "What can I list?",
    a: "Indie apps and products from founders, creators, and new business owners who do not have the money to launch or advertise.",
  },
  {
    q: "How do I get listed?",
    a: "Fill out the Get Listed form on this page, pay through Cash App to $Jenovate with your business name in the note, and your listing goes live once the payment lands.",
  },
  {
    q: "How do I cancel my $6 a month?",
    a: "Email g8tebreaker@gmail.com or use the form on this page and say cancel. We will take your listing down. No hassle, no hunting for a button, no runaround. You stop paying, we stop listing.",
  },
  {
    q: "What happens if my $6 a month is late?",
    a: "All of your listings pause until you pay. Pay and they go back up right away. There is no grace period. Founding listings ($19 once, for life) never pause. Why: Gatebreaker is run by one founder, and the $6 a month is what keeps the site running so your ad stays up. If a payment is missed, your listings pause until you pay — not to punish you, but because the site only stays up if the founders using it keep it up.",
  },
  {
    q: "What is the refund policy?",
    a: "The $19 founding fee and the $16 admittance fee are non-refundable once your listing goes live — they are one-time listing fees. If your listing never goes live because of an error on Gatebreaker's side, you get a full refund. The $6 a month is cancel-anytime: no refund for the month already paid, and no further charges. To request a refund, tell us why — we need to know what went wrong so we can fix it. A refund request without a reason does not go through. Use the refund form in My listings, or email g8tebreaker@gmail.com with your business name and the reason. Why: if you want a refund, tell us why. Jen reads every one. She needs to know what went wrong so she can fix it and make Gatebreaker better for founders. A refund without a reason does not help anyone — it just leaves the problem there for the next founder.",
  },
];

function Faq() {
  return (
    <section className="border-t border-paper/15">
      <div className="mx-auto max-w-[1240px] px-5 py-24 sm:px-8 sm:py-32">
        <div className="grid gap-10 md:grid-cols-12 md:gap-8">
          <div className="md:col-span-4">
            <Eyebrow index="02">Questions &amp; answers</Eyebrow>
          </div>
          <div className="md:col-span-8">
            <h2 className="font-display text-[clamp(1.85rem,4.4vw,3.15rem)] font-semibold leading-[1.04] tracking-[-0.035em]">
              Questions, answered.
            </h2>
            <dl className="mt-10">
              {FAQS.map((item) => (
                <div
                  key={item.q}
                  className="border-t border-paper/15 py-6 first:border-t-0 first:pt-0"
                >
                  <dt className="font-display text-[1.25rem] font-semibold leading-snug text-paper">
                    {item.q}
                  </dt>
                  <dd className="mt-3 max-w-[62ch] text-[1.1rem] leading-[1.75] text-paper">
                    {item.a}
                  </dd>
                </div>
              ))}
            </dl>
          </div>
        </div>
      </div>
    </section>
  );
}

function Showcase({ liveListings = [] }: { liveListings?: Listing[] }) {
  const [query, setQuery] = useState("");
  const [picked, setPicked] = useState<string[]>([]);
  const [shuffleKey, setShuffleKey] = useState(0);
  // Shuffle on load and on demand, client-side only so the server render stays stable.
  const ordered = useMemo(() => {
    // Pinned ads always stay at the top of the feed, in pinned order. They
    // are exempt from shuffling and from the interest-picker reorder — the
    // shuffle and the picks only move the cards below them. Search still
    // filters by what the visitor typed; a pinned card shows first when it
    // matches, and hides when it does not.
    const pinned = PINNED_LISTINGS;
    const others = ALL_LISTINGS.filter((l) => !pinned.includes(l));
    // Live listings from D1 — only ads whose payment was confirmed, newest
    // first, right after the pinned cards. Pending submissions never reach here.
    const real = [...liveListings].sort((a, b) => b.added.localeCompare(a.added));
    const examples = shuffle(others.filter((l) => !l.real));
    const rest = [...real, ...examples];
    const q = query.trim().toLowerCase();
    const matches = (l: Listing) =>
      !q || `${l.name} ${l.line} ${l.tag}`.toLowerCase().includes(q);
    const pinnedShown = pinned.filter(matches);
    const restShown = rest.filter(matches);
    if (picked.length === 0) return [...pinnedShown, ...restShown];
    // Pinned cards stay first; picked interests come next, the rest still show.
    return [
      ...pinnedShown,
      ...restShown.filter((l) => picked.includes(l.tag)),
      ...restShown.filter((l) => !picked.includes(l.tag)),
    ];
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query, picked, shuffleKey, liveListings]);

  return (
    <section id="showcase" className="scroll-mt-20 border-t border-paper/15">
      <div className="mx-auto max-w-[1240px] px-5 py-24 sm:px-8 sm:py-32">
        <div className="grid gap-10 md:grid-cols-12 md:gap-8">
          <div className="md:col-span-4">
            <Eyebrow index="04">The shelf</Eyebrow>
          </div>
          <div className="md:col-span-8">
            <h2 className="font-display text-[clamp(1.85rem,4.4vw,3.15rem)] font-semibold leading-[1.04] tracking-[-0.035em]">
              What a listing looks like
            </h2>
            <p className="mt-6 max-w-[56ch] text-[1.1rem] leading-[1.75] text-paper">
              The shelf is where a founder&rsquo;s product sits and where a visitor browses. The
              first card is Gatebreaker&rsquo;s own fundraiser ad, pinned to the top — it stays
              first no matter how the feed shuffles. New listings go to the front, right after it.
              The rest of the feed loops and shuffles, so it never plays back in the same order.
            </p>
          </div>
        </div>

        <div className="mt-12 flex flex-col gap-5">
          <label className="flex flex-col gap-3">
            <span className="label text-paper">Search the feed — by name or by what they sell</span>
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search products…"
              className="field"
            />
          </label>
          <div className="flex flex-wrap items-center gap-3">
            <span className="label text-paper">I&rsquo;m interested in:</span>
            {TAGS.map((tag) => (
              <button
                key={tag}
                type="button"
                aria-pressed={picked.includes(tag)}
                onClick={() => setPicked((p) => (p.includes(tag) ? p.filter((t) => t !== tag) : [...p, tag]))}
                className={`label rounded-full border px-4 py-2.5 transition ${picked.includes(tag) ? "border-lime bg-lime text-[#08090a]" : "border-paper/20 text-paper hover:border-lime/60 hover:text-lime"}`}
              >
                {tag}
              </button>
            ))}
            <button
              type="button"
              onClick={() => setShuffleKey((k) => k + 1)}
              className="label rounded-full border border-paper/20 px-4 py-2.5 text-paper transition hover:border-lime/60 hover:text-lime"
            >
              Shuffle the shelf
            </button>
          </div>
        </div>

        <p className="mt-12 flex flex-col gap-2 border border-paper/25 px-5 py-4 text-[0.92rem] leading-relaxed text-paper sm:flex-row sm:items-center sm:gap-4">
          <span className="label shrink-0 text-lime/80">Examples</span>
          <span>
            The cards marked Example below are layout examples. They are not customers, they are not real products, and
            nobody paid to appear here. Real listings are marked Real listing.
          </span>
        </p>

        <div className="mt-6 grid grid-cols-1 gap-px bg-paper/15 sm:grid-cols-2 lg:grid-cols-3">
          {ordered.map((item, i) => (
            <ListingCard key={`${item.name}-${i}`} item={item} index={i} />
          ))}
          {ordered.length === 0 && (
            <p className="p-6 text-[1.05rem] text-paper">Nothing matches that search yet. Try another word, or clear the search.</p>
          )}
        </div>

        <div className="mt-8 flex flex-wrap items-center justify-between gap-4">
          <p className="text-[1rem] text-paper">Your product goes here.</p>
          <a
            href="#get-listed"
            className="label group inline-flex items-center gap-3 text-paper transition hover:text-lime"
          >
            Ask for a founding listing
            <span aria-hidden className="h-px w-8 bg-paper/30 transition-all group-hover:w-12 group-hover:bg-lime" />
          </a>
        </div>
      </div>
    </section>
  );
}

const BUILDER_LAYOUTS = [
  { id: "classic", name: "Classic", note: "Clean card, lime hairline, hero art behind it." },
  { id: "spotlight", name: "Spotlight", note: "Big headline, product front and centre." },
  { id: "bold", name: "Bold", note: "Large type, strong lime block, fast animation." },
] as const;

type BuilderLayout = (typeof BUILDER_LAYOUTS)[number]["id"];

// ---- Pay-first gate (Ad Builder) ----
// A founder's unlock: the business name they paid under, what they paid,
// and the optional donation that was part of that payment. Stored in
// localStorage (key below) so the builder stays unlocked in that browser.
type BuilderUnlock = {
  business_name: string;
  unlocked_at: string;
  plan: "founding" | "regular";
  amount_cents: number;
  donate_amount_cents: number;
};

const UNLOCK_KEY = "gatebreaker-builder-unlock";

const DONATION_CENTS = [0, 500, 1000, 1900] as const;

// Derive the plan and the donation from the amount actually paid. The plan
// prices are $19 founding (once, for life) / $16 regular admittance (then
// $6 a month) / $6 regular monthly; anything above the plan price is the
// donation. Each plan price is tried in turn, so a $16 admittance plus a $5
// donation ($21) is read as regular, not mistaken for founding. If the
// extra is not one of the offered donation amounts, it is treated as no
// donation — the submit will then stay pending on the amount mismatch, and
// the payment is flagged for review, never published.
function derivePlanAndDonation(amountCents: number): {
  plan: "founding" | "regular";
  donateAmountCents: number;
} {
  for (const planCents of [1900, 1600, 600]) {
    const donate = amountCents - planCents;
    if ((DONATION_CENTS as readonly number[]).includes(donate)) {
      return {
        plan: planCents === 1900 ? "founding" : "regular",
        donateAmountCents: donate,
      };
    }
  }
  const planCents = amountCents >= 1900 ? 1900 : amountCents >= 1600 ? 1600 : 600;
  return {
    plan: planCents === 1900 ? "founding" : "regular",
    donateAmountCents: 0,
  };
}

function readUnlock(): BuilderUnlock | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(UNLOCK_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<BuilderUnlock>;
    if (typeof parsed.business_name !== "string" || !parsed.business_name.trim()) return null;
    if (typeof parsed.amount_cents !== "number" || parsed.amount_cents <= 0) return null;
    const derived = derivePlanAndDonation(parsed.amount_cents);
    return {
      business_name: parsed.business_name,
      unlocked_at: typeof parsed.unlocked_at === "string" ? parsed.unlocked_at : new Date().toISOString(),
      plan: derived.plan,
      amount_cents: parsed.amount_cents,
      donate_amount_cents: derived.donateAmountCents,
    };
  } catch {
    return null;
  }
}

function AdBuilder() {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [product, setProduct] = useState("");
  const [link, setLink] = useState("");
  const [imageUrl, setImageUrl] = useState("");
  const [headline, setHeadline] = useState("");
  const [adLine, setAdLine] = useState("");
  const [prompt, setPrompt] = useState("");
  const [layout, setLayout] = useState<BuilderLayout>("classic");
  const [longer, setLonger] = useState(false);
  const [variant, setVariant] = useState(0);
  const [fundraiserLink, setFundraiserLink] = useState("");
  const [fundraiserLine, setFundraiserLine] = useState("");
  const [fundraiserPlatform, setFundraiserPlatform] = useState("Ko-fi");
  const [fundraiserGoal, setFundraiserGoal] = useState("");
  const [fundraiserPurpose, setFundraiserPurpose] = useState("");
  const [built, setBuilt] = useState(false);
  const [honeypot, setHoneypot] = useState("");
  const [aiImage, setAiImage] = useState("");
  const [painting, setPainting] = useState(false);
  const [paintError, setPaintError] = useState<"" | "tomorrow" | "not-ready" | "failed" | "cap">("");
  const [paintsUsed, setPaintsUsed] = useState(0);
  const [lastPaintedPrompt, setLastPaintedPrompt] = useState("");
  // Saved as pending after submit — never live until the payment is confirmed.
  // status "live" means a confirmed payment already matched it at submit time.
  const [submitted, setSubmitted] = useState<null | {
    id: string;
    plan: string;
    expectedAmountCents: number;
    status: "pending" | "live";
    messages?: { confirmation?: string; next_steps?: string };
  }>(null);

  // ---- Pay-first gate ----
  // The builder (and the fundraiser builder inside it) is LOCKED until the
  // founder has paid. They cannot use any of the tools to build their ad or
  // fundraiser and walk off without paying. Pay first, then the tools unlock.
  // The unlock is stored in localStorage so it stays unlocked in that
  // browser. This is a soft lock — it stops casual free use. The HARD lock
  // is the publish flow: a listing goes live ONLY after a confirmed payment
  // match, and one payment publishes exactly one listing.
  const [unlock, setUnlock] = useState<BuilderUnlock | null>(() => readUnlock());
  const [gateName, setGateName] = useState("");
  const [gateDonation, setGateDonation] = useState("0");
  const [gateStatus, setGateStatus] = useState<"idle" | "checking" | "not-found" | "error">("idle");

  // Check the business name against the confirmed-payments list in D1. If it
  // matches, unlock the builder for this session. The donation is derived
  // from the amount actually paid (amount minus the plan price), never from
  // what the founder picked — so a wrong pick cannot break the payment match
  // at submit time.
  async function checkGate() {
    const businessName = gateName.trim();
    if (!businessName) return;
    setGateStatus("checking");
    try {
      const res = await fetch("/api/check-payment", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ business_name: businessName }),
      });
      const data = (await res.json().catch(() => null)) as {
        ok?: boolean;
        paid?: boolean;
        amount_cents?: number;
      } | null;
      if (data?.ok && data.paid && typeof data.amount_cents === "number") {
        const derived = derivePlanAndDonation(data.amount_cents);
        const next: BuilderUnlock = {
          business_name: businessName,
          unlocked_at: new Date().toISOString(),
          plan: derived.plan,
          amount_cents: data.amount_cents,
          donate_amount_cents: derived.donateAmountCents,
        };
        try {
          window.localStorage.setItem(UNLOCK_KEY, JSON.stringify(next));
        } catch {
          // Private mode or storage blocked — the builder still unlocks for
          // this page load; it just will not survive a reload.
        }
        setUnlock(next);
        // Prefill the business name so the submit matches the payment.
        setName(businessName);
        setGateStatus("idle");
      } else if (data?.ok) {
        setGateStatus("not-found");
      } else {
        setGateStatus("error");
      }
    } catch {
      setGateStatus("error");
    }
  }

  function lockBuilder() {
    try {
      window.localStorage.removeItem(UNLOCK_KEY);
    } catch {}
    setUnlock(null);
    setGateName("");
    setGateStatus("idle");
  }

  const PAINT_CAP = 3;

  const cleanLink = safeHttpUrl(link);
  const cleanImage = safeHttpUrl(imageUrl);
  const cleanFundraiser = safeHttpUrl(fundraiserLink);
  const finalHeadline = headline.trim() || (product.trim() ? `${product.trim()} — see it on Gatebreaker` : "Your product, on Gatebreaker");
  const finalLine = adLine.trim() || "Built by a founder. Seen without paying the ad gate.";
  const preview: Listing = {
    name: name.trim() || "Your business",
    line: finalLine,
    tag: "Tools",
    link: cleanLink || undefined,
    added: new Date().toISOString().slice(0, 10),
    real: false,
    fundraiserLink: cleanFundraiser || undefined,
    fundraiserLine: fundraiserLine.trim() || undefined,
    fundraiserGoal: fundraiserGoal.trim() || undefined,
    fundraiserPurpose: fundraiserPurpose.trim() || undefined,
  };

  const previewImage = aiImage || cleanImage;

  async function paintAd(words: string) {
    if (paintsUsed >= PAINT_CAP) {
      setPaintError("cap");
      return;
    }
    if (words === lastPaintedPrompt && aiImage) return; // already painted these words — no wasted paint
    setPainting(true);
    setPaintError("");
    try {
      const res = await fetch("/api/generate-ad", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        // The server gates painting on a confirmed payment for this business
        // name — send the name from the unlock record (the name on the Cash
        // App payment), falling back to the typed name.
        body: JSON.stringify({
          prompt: words,
          name,
          product,
          business_name: unlock?.business_name || name,
        }),
      });
      const data = (await res.json()) as { ok?: boolean; image?: string; error?: string };
      if (data.ok && typeof data.image === "string") {
        setAiImage(data.image);
        setLastPaintedPrompt(words);
        setPaintsUsed((n) => n + 1);
      } else if (data.error === "come-back-tomorrow") {
        setPaintError("tomorrow");
      } else if (data.error === "ai-not-configured") {
        setPaintError("not-ready");
      } else {
        setPaintError("failed");
      }
    } catch {
      setPaintError("failed");
    } finally {
      setPainting(false);
    }
  }

  function makeAd() {
    if (honeypot) return;
    // Live AI painting, $0 on Cloudflare Workers AI (FLUX.1 schnell) — the prompt
    // tool paints the ad in Gatebreaker's style, with CSS animation on top. It
    // never invents a product, and it cannot copy a real logo exactly — paste a
    // logo link above if the ad needs one. 3 paints per ad; if the free day is
    // used up, the button says come back tomorrow instead of failing silently.
    const words = prompt.trim();
    if (words && !headline.trim()) setHeadline(words.length > 80 ? words.slice(0, 80) : words);
    if (words && !adLine.trim()) setAdLine(words);
    setVariant((v) => v + 1);
    setBuilt(true);
    if (words) void paintAd(words);
  }

  // Submit saves the ad as PENDING — it never goes live from here. It goes
  // live only after the Cash App payment is confirmed. If no database is
  // configured yet, fall back to emailing Jen, exactly as before.
  async function submitAd() {
    if (honeypot) return;
    const payload = {
      business_name: name.trim(),
      email: email.trim(),
      product: product.trim(),
      link: cleanLink,
      image_url: cleanImage,
      ai_image: aiImage || "",
      headline: finalHeadline,
      ad_line: finalLine,
      layout,
      prompt: prompt.trim(),
      longer,
      tag: "Tools",
      fundraiser_platform: fundraiserPlatform,
      fundraiser_link: cleanFundraiser,
      fundraiser_line: fundraiserLine.trim(),
      fundraiser_goal: fundraiserGoal.trim(),
      fundraiser_purpose: fundraiserPurpose.trim(),
      // Honeypot: the server rejects a filled one. A human never fills it.
      honeypot,
      // The donation was chosen at the gate, as part of the payment that
      // unlocked the builder — it comes from the unlock record, not from a
      // checkbox here, so it can never drift from what was actually paid.
      donate_amount_cents: unlock?.donate_amount_cents ?? 0,
    };
    try {
      const res = await fetch("/api/submit-listing", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = (await res.json().catch(() => null)) as {
        ok?: boolean;
        id?: string;
        plan?: string;
        expected_amount_cents?: number;
        status?: string;
        messages?: { confirmation?: string; next_steps?: string };
      } | null;
      if (data?.ok && data.id) {
        setSubmitted({
          id: data.id,
          plan: data.plan ?? "founding",
          expectedAmountCents: data.expected_amount_cents ?? 1900,
          status: data.status === "live" ? "live" : "pending",
          messages: data.messages ?? undefined,
        });
        return;
      }
      mailtoFallback();
    } catch {
      mailtoFallback();
    }
  }

  function mailtoFallback() {
    const subject = encodeURIComponent(`Gatebreaker ad — ${name.trim() || product.trim() || "new founder"}`);
    const body = encodeURIComponent(
      [
        `Business: ${name}`,
        `Email: ${email}`,
        `Product: ${product}`,
        `Link: ${cleanLink}`,
        `Image link: ${cleanImage}`,
        `AI-painted image: ${aiImage ? "yes — generated in the builder; download it from the preview and attach it to this email" : "no"}`,
        `Layout: ${layout}${longer ? " (longer, smoother animation)" : ""}`,
        `Headline: ${finalHeadline}`,
        `Ad line: ${finalLine}`,
        `Prompt: ${prompt}`,
        `Fundraiser platform: ${fundraiserPlatform}`,
        `Fundraiser link: ${cleanFundraiser}`,
        `Fundraiser line: ${fundraiserLine}`,
        `Fundraiser goal: ${fundraiserGoal}`,
        `Fundraiser purpose: ${fundraiserPurpose}`,
        `Optional donation to Gatebreaker: ${donate ? `$${donateAmount}` : "no"}`,
        "",
        "I understand: my ad goes live once my Cash App payment to $Jenovate is confirmed.",
      ].join("\n"),
    );
    window.location.href = `mailto:${GATEBREAKER_EMAIL}?subject=${subject}&body=${body}`;
  }

  return (
    <section id="ad-builder" className="scroll-mt-20 border-t border-paper/15">
      <div className="mx-auto max-w-[1240px] px-5 py-24 sm:px-8 sm:py-32">
        <div className="grid gap-10 md:grid-cols-12 md:gap-8">
          <div className="md:col-span-4">
            <Eyebrow index="03">Ad Builder</Eyebrow>
          </div>
          <div className="md:col-span-8">
            <h2 className="font-display text-[clamp(1.85rem,4.4vw,3.15rem)] font-semibold leading-[1.04] tracking-[-0.035em]">
              Build your own ad, right here.
            </h2>
            <p className="mt-6 max-w-[56ch] text-[1.1rem] leading-[1.75] text-paper">
              Your pictures, your words, turned into a painted, animated ad — with a live preview
              exactly as it will look in the feed. You can edit it and redo it. Pay first to unlock
              the builder — $19 once, for life, for a founding listing (first 200 founders); after
              the first 200, a $16 one-time admittance fee, then $6 a month — and once
              your payment is confirmed, your ad goes live automatically when you submit it.
              Gatebreaker does not collect or keep your data. You keep it. Gatebreaker takes no cut
              and no tie. Only members get an ad.
            </p>
            <p className="mt-4 max-w-[56ch] text-[1rem] leading-relaxed text-paper">
              Security first: links are checked, picture links must be http or https, no file uploads
              are run on this site, and every field has a length limit. No spam and no viruses get in
              through the builder — and nothing here can travel to anything else.
            </p>
          </div>
        </div>

        {!unlock ? (
          <div className="mt-14 border border-gold/40 bg-[rgba(227,179,65,0.05)] px-5 py-8 sm:px-8">
            <p className="label text-gold">Pay first — then the builder unlocks</p>
            <h3 className="mt-4 font-display text-[clamp(1.5rem,3vw,2rem)] font-semibold leading-[1.1] tracking-[-0.02em]">
              The Ad Builder is for members.
            </h3>
            <p className="mt-4 max-w-[56ch] text-[1.1rem] leading-[1.75] text-paper">
              Build your ad and your fundraiser here — but only after you pay. That is how the tool
              stays free to run, and how nobody walks off with an ad they did not pay for. Pay $19
              once, for life, for a founding listing (first 200 founders). After the first 200, a
              $16 one-time admittance fee, then $6 a month. Pay via
              business Cash App, cash.app/$Jenovate — and put your business name in the note so the
              payment can be matched to you.
            </p>
            <div className="mt-8 flex flex-col gap-7">
              <div>
                <span className="label text-paper">Optional donation to Gatebreaker</span>
                <div className="mt-4 flex flex-wrap gap-3">
                  {[
                    { value: "0", label: "No donation", note: "$0" },
                    { value: "5", label: "$5", note: "a coffee" },
                    { value: "10", label: "$10", note: "a meal" },
                    { value: "19", label: "$19", note: "a founding gift" },
                  ].map((opt) => (
                    <button
                      key={opt.value}
                      type="button"
                      aria-pressed={gateDonation === opt.value}
                      onClick={() => setGateDonation(opt.value)}
                      className={`rounded-full border px-4 py-3 text-left transition ${gateDonation === opt.value ? "border-gold bg-gold text-[#08090a]" : "border-paper/20 text-paper hover:border-gold/60"}`}
                    >
                      <span className="label block">{opt.label}</span>
                      <span className="mt-1 block text-[0.9rem] normal-case tracking-normal">{opt.note}</span>
                    </button>
                  ))}
                </div>
                <p className="mt-3 text-[0.95rem] leading-relaxed text-paper">
                  The donation is added to your payment — pay ${19 + Number(gateDonation)} total.
                </p>
              </div>
              <label className="flex flex-col gap-3">
                <span className="label text-paper">Business name — exactly as you put it in the Cash App note</span>
                <input
                  value={gateName}
                  onChange={(e) => setGateName(e.target.value.slice(0, 120))}
                  placeholder="Your business"
                  className="field"
                />
              </label>
              <div className="flex flex-wrap items-center gap-5">
                <a
                  href={CASH_APP_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="label rounded-full bg-lime px-6 py-4 text-[#08090a] transition hover:bg-[#d6ff6a]"
                >
                  Pay ${19 + Number(gateDonation)} — Cash App $Jenovate
                </a>
                <button
                  type="button"
                  onClick={checkGate}
                  disabled={gateStatus === "checking" || !gateName.trim()}
                  className="label rounded-full border border-lime/60 px-6 py-4 text-lime transition hover:bg-lime hover:text-[#08090a] disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {gateStatus === "checking" ? "Checking…" : "I paid — unlock the builder"}
                </button>
              </div>
              <p aria-live="polite" className="text-[1rem] leading-relaxed">
                {gateStatus === "not-found" && (
                  <span className="text-paper">
                    Payment not found yet — it can take up to 5 minutes after you pay. Check your
                    business name matches the note you put on the payment.
                  </span>
                )}
                {gateStatus === "error" && (
                  <span className="text-paper">That didn&rsquo;t go through. Try again in a moment.</span>
                )}
                {gateStatus === "idle" && (
                  <span className="text-paper">
                    Pay first, then type your business name and press &ldquo;I paid — unlock the
                    builder&rdquo;. The builder stays unlocked in this browser.
                  </span>
                )}
              </p>
            </div>
          </div>
        ) : (
          <div className="mt-14 grid gap-12 lg:grid-cols-2">
            <div className="flex flex-col gap-7">
              <div className="flex flex-wrap items-center justify-between gap-3 border border-lime/40 bg-[rgba(200,247,81,0.05)] px-5 py-4">
                <p className="text-[1rem] leading-relaxed text-paper">
                  Builder unlocked for <span className="text-lime">{unlock.business_name}</span>
                  {unlock.donate_amount_cents > 0 && (
                    <>
                      {" "}— with a ${(unlock.donate_amount_cents / 100).toFixed(0)} donation to
                      Gatebreaker, part of your payment.
                    </>
                  )}
                </p>
                <button
                  type="button"
                  onClick={lockBuilder}
                  className="label text-paper transition hover:text-lime"
                >
                  Not you? Lock the builder
                </button>
              </div>
            <div id="fundraiser" className="scroll-mt-24 border border-gold/40 bg-[rgba(227,179,65,0.05)] px-5 py-5">
              <p className="label text-gold">Your fundraiser — on the same card</p>
              <p className="mt-3 text-[1rem] leading-relaxed text-paper">
                Every founder can add their own fundraiser to their ad. Gatebreaker stores the link,
                not the money — donations go through your fundraiser platform, not through Gatebreaker.
              </p>
              <div className="mt-6 flex flex-col gap-7">
                <label className="flex flex-col gap-3">
                  <span className="label text-paper">Fundraiser platform</span>
                  <select value={fundraiserPlatform} onChange={(e) => setFundraiserPlatform(e.target.value)} className="field bg-ink">
                    <option>Ko-fi</option>
                    <option>GoFundMe</option>
                    <option>Cash App</option>
                    <option>Other — paste the link below</option>
                  </select>
                </label>
                <label className="flex flex-col gap-3">
                  <span className="label text-paper">Fundraiser link</span>
                  <input type="url" value={fundraiserLink} onChange={(e) => setFundraiserLink(e.target.value.slice(0, 300))} placeholder="https://…" className="field" />
                </label>
                <label className="flex flex-col gap-3">
                  <span className="label text-paper">Fundraiser line — short</span>
                  <input value={fundraiserLine} onChange={(e) => setFundraiserLine(e.target.value.slice(0, 200))} placeholder="Help us…" className="field" />
                </label>
                <div className="grid gap-7 sm:grid-cols-2">
                  <label className="flex flex-col gap-3">
                    <span className="label text-paper">Goal</span>
                    <input value={fundraiserGoal} onChange={(e) => setFundraiserGoal(e.target.value.slice(0, 120))} placeholder="$500 — for…" className="field" />
                  </label>
                  <label className="flex flex-col gap-3">
                    <span className="label text-paper">What the money is for / where it goes</span>
                    <input value={fundraiserPurpose} onChange={(e) => setFundraiserPurpose(e.target.value.slice(0, 200))} placeholder="…" className="field" />
                  </label>
                </div>
                <p className="text-[0.95rem] leading-relaxed text-paper">
                  How to build your fundraiser page: pick a platform above, set a goal, say what the
                  money is for and where it is going. That page lives on Ko-fi or GoFundMe — your
                  Gatebreaker card just links to it.
                </p>
              </div>
            </div>
            <label className="flex flex-col gap-3">
              <span className="label text-paper">Business name</span>
              <input required value={name} onChange={(e) => setName(e.target.value.slice(0, 120))} placeholder="Your business" className="field" />
            </label>
            <label className="flex flex-col gap-3">
              <span className="label text-paper">Email — so we can confirm your listing</span>
              <input type="email" value={email} onChange={(e) => setEmail(e.target.value.slice(0, 200))} placeholder="you@yourproduct.com" className="field" />
            </label>
            <div className="grid gap-7 sm:grid-cols-2">
              <label className="flex flex-col gap-3">
                <span className="label text-paper">What you sell</span>
                <input value={product} onChange={(e) => setProduct(e.target.value.slice(0, 120))} placeholder="What it is" className="field" />
              </label>
              <label className="flex flex-col gap-3">
                <span className="label text-paper">Product link</span>
                <input type="url" value={link} onChange={(e) => setLink(e.target.value.slice(0, 300))} placeholder="https://" className="field" />
              </label>
            </div>
            <label className="flex flex-col gap-3">
              <span className="label text-paper">Picture or logo — paste an image link (no file upload)</span>
              <input type="url" value={imageUrl} onChange={(e) => setImageUrl(e.target.value.slice(0, 300))} placeholder="https://…/your-picture.png" className="field" />
            </label>
            <div>
              <span className="label text-paper">Pick a card layout</span>
              <div className="mt-4 flex flex-wrap gap-3">
                {BUILDER_LAYOUTS.map((l) => (
                  <button
                    key={l.id}
                    type="button"
                    aria-pressed={layout === l.id}
                    onClick={() => setLayout(l.id)}
                    className={`rounded-full border px-4 py-3 text-left transition ${layout === l.id ? "border-lime bg-lime text-[#08090a]" : "border-paper/20 text-paper hover:border-lime/60"}`}
                  >
                    <span className="label block">{l.name}</span>
                    <span className="mt-1 block text-[0.9rem] normal-case tracking-normal">{l.note}</span>
                  </button>
                ))}
              </div>
            </div>
            <label className="flex flex-col gap-3">
              <span className="label text-paper">Prompt — describe the ad you want, in your words</span>
              <textarea rows={3} value={prompt} onChange={(e) => setPrompt(e.target.value.slice(0, 600))} placeholder="Paint it like… make it feel like… say it in my words…" className="field resize-none" />
              <span className="text-[0.95rem] leading-relaxed text-paper">
                “Make my ad” paints it free with AI, in Gatebreaker&rsquo;s style — 3 paints per ad.
                It can&rsquo;t copy your real logo exactly, so paste your logo link above if the ad needs it.
              </span>
            </label>
            <label className="flex flex-col gap-3">
              <span className="label text-paper">Headline</span>
              <input value={headline} onChange={(e) => setHeadline(e.target.value.slice(0, 120))} placeholder="Your headline" className="field" />
            </label>
            <label className="flex flex-col gap-3">
              <span className="label text-paper">Ad line</span>
              <textarea rows={2} value={adLine} onChange={(e) => setAdLine(e.target.value.slice(0, 600))} placeholder="One line about it" className="field resize-none" />
            </label>
            <label className="flex items-center gap-3 text-[1.05rem] text-paper">
              <input type="checkbox" checked={longer} onChange={(e) => setLonger(e.target.checked)} />
              Make it longer, so the animation is smoother and flows
            </label>
            <div className="flex flex-wrap gap-3">
              <button type="button" onClick={makeAd} disabled={painting} className="label rounded-full bg-lime px-6 py-4 text-[#08090a] transition hover:bg-[#d6ff6a] disabled:opacity-50">
                {painting ? "Painting…" : "Make my ad"}
              </button>
              <button type="button" onClick={() => { setVariant((v) => v + 1); setBuilt(true); }} className="label rounded-full border border-paper/20 px-6 py-4 text-paper transition hover:border-lime/60 hover:text-lime">
                Redo it
              </button>
            </div>

            <div className="border-t border-paper/15 pt-8">
              <p className="label text-lime/80">Your payment</p>
              <p className="mt-4 text-[1rem] leading-relaxed text-paper">
                You already paid ${(unlock.amount_cents / 100).toFixed(0)} via business Cash App,
                cash.app/$Jenovate
                {unlock.donate_amount_cents > 0 && (
                  <>, including a ${(unlock.donate_amount_cents / 100).toFixed(0)} donation to Gatebreaker</>
                )}
                . Once you submit, your ad goes live automatically — your payment is already
                confirmed. To change the donation, lock the builder above and pay again with a
                different amount. Stripe comes when the business is registered.
              </p>
            </div>

            <input aria-hidden tabIndex={-1} value={honeypot} onChange={(e) => setHoneypot(e.target.value)} className="hidden" />
            {submitted ? (
              <div className="border border-lime/40 bg-[rgba(200,247,81,0.05)] px-5 py-5">
                {submitted.status === "live" ? (
                  <>
                    <p className="label text-lime/80">Your ad is live</p>
                    <p className="mt-3 text-[1rem] leading-relaxed text-paper">
                      Payment received, thank you. Your ad is on The shelf now — share it from the
                      card.
                    </p>
                  </>
                ) : (
                  <>
                    <p className="label text-lime/80">Saved — waiting on your payment</p>
                    <p className="mt-3 text-[1rem] leading-relaxed text-paper">
                      Your ad is saved and waiting. Pay ${(submitted.expectedAmountCents / 100).toFixed(0)} via
                      Cash App $Jenovate — put your business name in the note so the payment can be
                      matched. Once your payment is confirmed, your ad goes live automatically.
                    </p>
                    <a
                      href={CASH_APP_URL}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="label mt-4 inline-block rounded-full bg-lime px-6 py-3.5 text-[#08090a] transition hover:bg-[#d6ff6a]"
                    >
                      Pay ${(submitted.expectedAmountCents / 100).toFixed(0)} — Cash App $Jenovate
                    </a>
                  </>
                )}
              </div>
            ) : (
              <>
                <button type="button" onClick={submitAd} className="label rounded-full bg-lime px-6 py-4 text-[#08090a] transition hover:bg-[#d6ff6a]">
                  Submit my ad to Gatebreaker
                </button>
                <p className="text-[0.95rem] leading-relaxed text-paper">
                  Your ad goes live once your Cash App payment to $Jenovate is confirmed. Nothing
                  goes live before the payment lands. By submitting, you agree to the{" "}
                  <a href="/terms" className="underline decoration-paper/40 underline-offset-4 transition hover:text-lime">
                    Terms of Service
                  </a>{" "}
                  and the{" "}
                  <a href="/privacy" className="underline decoration-paper/40 underline-offset-4 transition hover:text-lime">
                    Privacy Policy
                  </a>
                  .
                </p>
              </>
            )}
          </div>

          <div>
            <p className="label text-paper">Live preview — exactly as it will look in the feed</p>
            <div key={`${layout}-${variant}-${longer}-${paintsUsed}`} className={`mt-5 grid gap-px bg-paper/15 ${longer ? "ad-long" : ""}`}>
              <div className={layout === "bold" ? "bg-ink" : ""}>
                {previewImage && <img src={previewImage} alt="" className="h-40 w-full object-cover opacity-90" />}
                <ListingCard item={preview} index={0} />
              </div>
            </div>
            {built && (
              <p className="mt-4 text-[1rem] text-paper">
                Built from your words, in the {layout} layout{longer ? ", longer and smoother" : ""}. Edit
                anything on the left and press Redo it to see it again.
              </p>
            )}
            {painting && <p className="mt-4 text-[1rem] text-lime/80">Painting your ad…</p>}
            {paintError === "tomorrow" && (
              <p className="mt-4 text-[1rem] text-paper">
                Come back tomorrow — today&rsquo;s free painting is used up. You can still paste your own image link above.
              </p>
            )}
            {paintError === "not-ready" && (
              <p className="mt-4 text-[1rem] text-paper">
                AI painting is not live yet — it switches on once the site is on Cloudflare. You can still paste your own image link above.
              </p>
            )}
            {paintError === "failed" && (
              <p className="mt-4 text-[1rem] text-paper">
                Painting didn&rsquo;t work this time — try again, or paste your own image link above.
              </p>
            )}
            {paintError === "cap" && (
              <p className="mt-4 text-[1rem] text-paper">
                You&rsquo;ve used your 3 paints for this ad — paste your own image link above, or start over.
              </p>
            )}
            {aiImage && (
              <div className="mt-4 flex flex-wrap items-center gap-4">
                <a href={aiImage} download="gatebreaker-ad.jpg" className="label rounded-full border border-lime/60 px-5 py-3 text-lime transition hover:bg-lime hover:text-[#08090a]">
                  Download your painted ad
                </a>
                <button type="button" onClick={() => { setAiImage(""); setLastPaintedPrompt(""); }} className="label text-paper transition hover:text-lime">
                  Use my own image link instead
                </button>
              </div>
            )}
            {paintsUsed > 0 && (
              <p className="mt-3 text-[0.95rem] text-paper">
                Paints used: {paintsUsed} of 3 for this ad. The painted image is free — it costs Gatebreaker nothing.
              </p>
            )}
          </div>
        </div>
        )}
      </div>
    </section>
  );
}

type FormState = "idle" | "sending" | "saved" | "pending" | "error";

function GetListed() {
  const [state, setState] = useState<FormState>("idle");
  const [pendingPay, setPendingPay] = useState<null | { expectedAmountCents: number }>(null);
  const [liveListed, setLiveListed] = useState(false);
  const [form, setForm] = useState({
    name: "",
    email: "",
    product: "",
    link: "",
    pitch: "",
    fundraiserLink: "",
    fundraiserLine: "",
  });

  const set = (key: keyof typeof form) => (e: { target: { value: string } }) =>
    setForm((prev) => ({ ...prev, [key]: e.target.value }));

  function mailtoFallback() {
    const subject = encodeURIComponent(`Gatebreaker listing — ${form.product || form.name}`);
    const body = encodeURIComponent(
      [
        `Name: ${form.name}`,
        `Email: ${form.email}`,
        `Product: ${form.product}`,
        `Link: ${form.link}`,
        `One line: ${form.pitch}`,
        `Fundraiser link: ${form.fundraiserLink}`,
        `Fundraiser line: ${form.fundraiserLine}`,
      ].join("\n"),
    );
    window.location.href = `mailto:${GATEBREAKER_EMAIL}?subject=${subject}&body=${body}`;
  }

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (state === "sending") return;
    setState("sending");
    try {
      const res = await fetch("/api/submit-listing", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          business_name: form.name,
          email: form.email,
          product: form.product,
          link: form.link,
          headline: form.product,
          ad_line: form.pitch,
          fundraiser_link: form.fundraiserLink,
          fundraiser_line: form.fundraiserLine,
        }),
      });
      const data = (await res.json().catch(() => null)) as {
        ok?: boolean;
        expected_amount_cents?: number;
        status?: string;
      } | null;
      if (res.ok && data?.ok) {
        // Pay-first flow, second half: if the founder already paid (their
        // payment is in confirmed_payments), the submit went live on the
        // spot — no pay button, just the live confirmation.
        if (data.status === "live") {
          setLiveListed(true);
          setPendingPay(null);
        } else {
          setPendingPay({ expectedAmountCents: data.expected_amount_cents ?? 1900 });
        }
        setState("saved");
      } else {
        // No database configured yet (or the submit failed) — open the founder's
        // email to g8tebreaker@gmail.com. Nothing is lost and nothing is stored
        // anywhere else.
        mailtoFallback();
        setState("pending");
      }
    } catch {
      mailtoFallback();
      setState("error");
    }
  }

  return (
    <section id="get-listed" className="scroll-mt-20 border-t border-paper/15">
      <div className="mx-auto max-w-[1240px] px-5 py-24 sm:px-8 sm:py-32">
        <div className="grid gap-14 md:grid-cols-12 md:gap-8">
          <div className="md:col-span-5">
            <Eyebrow index="05">Get listed</Eyebrow>
            <h2 className="mt-8 font-display text-[clamp(1.85rem,4.4vw,3.15rem)] font-semibold leading-[1.04] tracking-[-0.035em]">
              Put your name on the shelf.
            </h2>
            <p className="mt-7 max-w-[42ch] text-[1.1rem] leading-[1.75] text-paper">
              Tell us what you&rsquo;re building. There are two ways to get listed: $19 once, for
              life, if you are among the first 200 founding listings; after the first 200, a $16
              one-time admittance fee, then $6 a month. No ad budget, no
              auction for placement.
            </p>
            <p className="mt-5 max-w-[42ch] text-[1.1rem] leading-[1.75] text-paper">
              No charge to enquire. Nothing goes live until your payment is confirmed.
            </p>
            <div className="mt-10 flex items-center gap-3 border-t border-paper/15 pt-6">
              <span className="size-1 rounded-full bg-lime" />
              <span className="label text-paper">$19 once, for life (first 200) · $16 admittance, then $6/month</span>
            </div>
          </div>

          <div className="md:col-span-7 md:pl-8">
            <form onSubmit={onSubmit} className="flex flex-col gap-7">
              <div className="grid gap-7 sm:grid-cols-2">
                <label className="flex flex-col gap-3">
                  <span className="label text-paper">Your name</span>
                  <input
                    required
                    name="name"
                    autoComplete="name"
                    value={form.name}
                    onChange={set("name")}
                    placeholder="Ada Lovelace"
                    className="field"
                  />
                </label>
                <label className="flex flex-col gap-3">
                  <span className="label text-paper">Email</span>
                  <input
                    required
                    type="email"
                    name="email"
                    autoComplete="email"
                    value={form.email}
                    onChange={set("email")}
                    placeholder="you@yourproduct.com"
                    className="field"
                  />
                </label>
              </div>

              <div className="grid gap-7 sm:grid-cols-2">
                <label className="flex flex-col gap-3">
                  <span className="label text-paper">Product name</span>
                  <input
                    required
                    name="product"
                    value={form.product}
                    onChange={set("product")}
                    placeholder="What it is called"
                    className="field"
                  />
                </label>
                <label className="flex flex-col gap-3">
                  <span className="label text-paper">Link</span>
                  <input
                    required
                    type="url"
                    name="link"
                    value={form.link}
                    onChange={set("link")}
                    placeholder="https://"
                    className="field"
                  />
                </label>
              </div>

              <label className="flex flex-col gap-3">
                <span className="label text-paper">One line about it</span>
                <textarea
                  required
                  name="pitch"
                  rows={3}
                  value={form.pitch}
                  onChange={set("pitch")}
                  placeholder="What it does, who it is for, why it exists."
                  className="field resize-none"
                />
              </label>

              <div className="grid gap-7 sm:grid-cols-2">
                <label className="flex flex-col gap-3">
                  <span className="label text-paper">Your fundraiser link — optional</span>
                  <input
                    type="url"
                    name="fundraiserLink"
                    value={form.fundraiserLink}
                    onChange={set("fundraiserLink")}
                    placeholder="https://ko-fi.com/… or gofundme.com/…"
                    className="field"
                  />
                </label>
                <label className="flex flex-col gap-3">
                  <span className="label text-paper">Fundraiser line — optional</span>
                  <input
                    name="fundraiserLine"
                    value={form.fundraiserLine}
                    onChange={set("fundraiserLine")}
                    placeholder="Help us…"
                    className="field"
                  />
                </label>
              </div>

              <div className="border border-lime/40 bg-[rgba(200,247,81,0.05)] px-5 py-5">
                <p className="label text-lime/80">Pay first — $19 once, for life, first 200 only</p>
                <p className="mt-3 text-[1rem] leading-relaxed text-paper">
                  After you submit, pay via business Cash App, cash.app/$Jenovate — put your
                  business name in the note so the payment can be matched. Once your payment is
                  confirmed, your card goes live automatically. Regular listings after the first
                  200 start with a $16 one-time admittance fee, then $6 a month, collected by hand until Stripe is live.
                </p>
                <a
                  href={CASH_APP_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="label mt-4 inline-block rounded-full bg-lime px-6 py-3.5 text-[#08090a] transition hover:bg-[#d6ff6a]"
                >
                  Pay $19 — Cash App $Jenovate
                </a>
              </div>

              <p className="text-[0.95rem] leading-relaxed text-paper">
                By submitting, you agree to the{" "}
                <a href="/terms" className="underline decoration-paper/40 underline-offset-4 transition hover:text-lime">
                  Terms of Service
                </a>{" "}
                and the{" "}
                <a href="/privacy" className="underline decoration-paper/40 underline-offset-4 transition hover:text-lime">
                  Privacy Policy
                </a>
                . Your data stays yours.
              </p>

              <div className="flex flex-wrap items-center gap-5 pt-1">
                <button
                  type="submit"
                  disabled={state === "sending"}
                  className="label rounded-full bg-lime px-6 py-4 text-[#08090a] transition hover:bg-[#d6ff6a] disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {state === "sending" ? "Sending…" : "Request a listing"}
                </button>
                {state === "saved" && pendingPay && (
                  <a
                    href={CASH_APP_URL}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="label rounded-full bg-lime px-6 py-4 text-[#08090a] transition hover:bg-[#d6ff6a]"
                  >
                    Pay ${(pendingPay.expectedAmountCents / 100).toFixed(0)} — Cash App $Jenovate
                  </a>
                )}
                <p aria-live="polite" className="max-w-[34ch] text-[0.95rem] leading-relaxed">
                  {state === "saved" && liveListed && (
                    <span className="text-paper">
                      Your card is live — it&rsquo;s on The shelf now. Share it from the card.
                    </span>
                  )}
                  {state === "saved" && !liveListed && pendingPay && (
                    <span className="text-paper">
                      Saved. Now pay ${(pendingPay.expectedAmountCents / 100).toFixed(0)} via Cash
                      App $Jenovate — put your business name in the note so the payment can be
                      matched. Once your payment is confirmed, your card goes live automatically.
                    </span>
                  )}
                  {state === "saved" && !liveListed && !pendingPay && (
                    <span className="text-paper">
                      Got it. You&rsquo;re on the founding list — we&rsquo;ll come back to you when
                      listings open.
                    </span>
                  )}
                  {state === "pending" && (
                    <span className="text-paper">
                      Your email to {GATEBREAKER_EMAIL} is open — send it to complete your request.
                      Nothing was stored anywhere else.
                    </span>
                  )}
                  {state === "error" && (
                    <span className="text-paper">
                      That didn&rsquo;t go through. Try again in a moment.
                    </span>
                  )}
                  {(state === "idle" || state === "sending") && (
                    <span className="text-paper">
                      $19 once, for life, for the first 200 listings; after that, a $16 one-time
                      admittance fee, then $6/month. No charge to enquire.
                    </span>
                  )}
                </p>
              </div>
            </form>
          </div>
        </div>
      </div>
    </section>
  );
}

// ---- My listings (Gap 3 + Gap 4) ----
// No accounts. A founder enters the business name and the email they listed
// with, and sees their listings with true totals (views, clicks, Yay/Nay,
// skips, notes) plus their billing status. They can edit a listing's words,
// link, and picture right here, and they can request a refund — with a
// reason, which is required, because Jen reads every one and needs to know
// what went wrong so she can fix it.
type FounderListing = {
  id: string;
  listing: Listing;
  product: string;
  plan: string;
  status: string;
  headline: string;
  ad_line: string;
  link: string | null;
  image_url: string | null;
  tag: string;
  fundraiser_platform: string | null;
  fundraiser_link: string | null;
  fundraiser_line: string | null;
  fundraiser_goal: string | null;
  fundraiser_purpose: string | null;
  published_at: string | null;
  stats: { views: number; clicks: number; yay: number; nay: number; skips: number; notes: string[] };
};

type EditDraft = {
  product: string;
  link: string;
  image_url: string;
  headline: string;
  ad_line: string;
  tag: string;
  fundraiser_platform: string;
  fundraiser_link: string;
  fundraiser_line: string;
  fundraiser_goal: string;
  fundraiser_purpose: string;
};

function FounderDashboard() {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [lookupState, setLookupState] = useState<"idle" | "loading" | "done" | "error" | "not-found">("idle");
  const [billing, setBilling] = useState<null | { plan: string; paid_through: string }>(null);
  const [listings, setListings] = useState<FounderListing[]>([]);
  const [drafts, setDrafts] = useState<Record<string, EditDraft>>({});
  const [editSaved, setEditSaved] = useState<Record<string, boolean>>({});
  const [refundReason, setRefundReason] = useState<Record<string, string>>({});
  const [refundSent, setRefundSent] = useState<Record<string, boolean>>({});
  const [refundError, setRefundError] = useState<Record<string, string>>({});

  function draftFor(l: FounderListing): EditDraft {
    return (
      drafts[l.id] ?? {
        product: l.product,
        link: l.link || "",
        image_url: l.image_url || "",
        headline: l.headline,
        ad_line: l.ad_line,
        tag: l.tag,
        fundraiser_platform: l.fundraiser_platform || "",
        fundraiser_link: l.fundraiser_link || "",
        fundraiser_line: l.fundraiser_line || "",
        fundraiser_goal: l.fundraiser_goal || "",
        fundraiser_purpose: l.fundraiser_purpose || "",
      }
    );
  }

  function setDraft(id: string, patch: Partial<EditDraft>) {
    setDrafts((d) => ({ ...d, [id]: { ...draftFor(listings.find((l) => l.id === id)!), ...patch } }));
  }

  async function lookup() {
    if (!name.trim()) return;
    setLookupState("loading");
    try {
      const res = await fetch("/api/founder-stats", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ business_name: name.trim(), email: email.trim() }),
      });
      const data = (await res.json().catch(() => null)) as {
        ok?: boolean;
        found?: boolean;
        billing?: { plan: string; paid_through: string } | null;
        listings?: FounderListing[];
      } | null;
      if (data?.ok && data.found && data.listings) {
        setListings(data.listings);
        setBilling(data.billing ?? null);
        setDrafts({});
        setEditSaved({});
        setLookupState("done");
      } else if (data?.ok) {
        setListings([]);
        setBilling(null);
        setLookupState("not-found");
      } else {
        setLookupState("error");
      }
    } catch {
      setLookupState("error");
    }
  }

  async function saveEdit(l: FounderListing) {
    const d = draftFor(l);
    try {
      const res = await fetch("/api/edit-listing", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          business_name: name.trim(),
          email: email.trim(),
          submission_id: l.id,
          product: d.product,
          link: d.link,
          image_url: d.image_url,
          headline: d.headline,
          ad_line: d.ad_line,
          tag: d.tag,
          fundraiser_platform: d.fundraiser_platform,
          fundraiser_link: d.fundraiser_link,
          fundraiser_line: d.fundraiser_line,
          fundraiser_goal: d.fundraiser_goal,
          fundraiser_purpose: d.fundraiser_purpose,
        }),
      });
      const data = (await res.json().catch(() => null)) as { ok?: boolean } | null;
      if (data?.ok) {
        setEditSaved((s) => ({ ...s, [l.id]: true }));
        // Refresh the stats so the listing shown matches what was saved.
        await lookup();
      }
    } catch {
      /* the edit just doesn't go through — the founder can try again */
    }
  }

  async function requestRefund(l: FounderListing) {
    const reason = (refundReason[l.id] || "").trim();
    if (reason.length < 10) {
      setRefundError((e) => ({
        ...e,
        [l.id]: "Tell us why — at least a few words, so Jen knows what went wrong.",
      }));
      return;
    }
    try {
      const res = await fetch("/api/refund-request", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          business_name: name.trim(),
          email: email.trim(),
          submission_id: l.id,
          reason,
        }),
      });
      const data = (await res.json().catch(() => null)) as { ok?: boolean; error?: string } | null;
      if (data?.ok) {
        setRefundSent((s) => ({ ...s, [l.id]: true }));
        setRefundError((e) => ({ ...e, [l.id]: "" }));
      } else if (data?.error === "reason-required") {
        setRefundError((e) => ({
          ...e,
          [l.id]: "Tell us why — a refund request needs a reason.",
        }));
      }
    } catch {
      /* the request just doesn't go through — the founder can try again */
    }
  }

  return (
    <section id="my-listings" className="scroll-mt-20 border-t border-paper/15">
      <div className="mx-auto max-w-[1240px] px-5 py-24 sm:px-8 sm:py-32">
        <div className="grid gap-10 md:grid-cols-12 md:gap-8">
          <div className="md:col-span-4">
            <Eyebrow index="06">My listings</Eyebrow>
          </div>
          <div className="md:col-span-8">
            <h2 className="font-display text-[clamp(1.85rem,4.4vw,3.15rem)] font-semibold leading-[1.04] tracking-[-0.035em]">
              See how your ad is doing.
            </h2>
            <p className="mt-6 max-w-[56ch] text-[1.1rem] leading-[1.75] text-paper">
              No account. Type your business name and the email you listed with, and you will see
              your listings with true totals — views, clicks, Yay, Nay, skips, and what people
              said. You can edit a listing&rsquo;s words, link, and picture right here, and you
              can request a refund.
            </p>
          </div>
        </div>

        <div className="mt-14 flex flex-col gap-7">
          <div className="grid gap-7 sm:grid-cols-2">
            <label className="flex flex-col gap-3">
              <span className="label text-paper">Business name — as you put it in the Cash App note</span>
              <input
                value={name}
                onChange={(e) => setName(e.target.value.slice(0, 120))}
                placeholder="Your business"
                className="field"
              />
            </label>
            <label className="flex flex-col gap-3">
              <span className="label text-paper">Email — the one you listed with</span>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value.slice(0, 200))}
                placeholder="you@yourproduct.com"
                className="field"
              />
            </label>
          </div>
          <div>
            <button
              type="button"
              onClick={lookup}
              disabled={lookupState === "loading" || !name.trim()}
              className="label rounded-full bg-lime px-6 py-4 text-[#08090a] transition hover:bg-[#d6ff6a] disabled:cursor-not-allowed disabled:opacity-60"
            >
              {lookupState === "loading" ? "Looking…" : "Look up my listings"}
            </button>
            {lookupState === "not-found" && (
              <p className="mt-4 text-[1rem] leading-relaxed text-paper">
                Nothing found under that business name and email. Check the spelling, and make sure
                the email is the one you listed with.
              </p>
            )}
            {lookupState === "error" && (
              <p className="mt-4 text-[1rem] leading-relaxed text-paper">
                That didn&rsquo;t go through. Try again in a moment.
              </p>
            )}
          </div>

          {lookupState === "done" && (
            <>
              {billing && (
                <div className="border border-paper/25 px-5 py-4">
                  <p className="text-[1rem] leading-relaxed text-paper">
                    {billing.plan === "founding"
                      ? "Founding listing — $19 once, for life. It never pauses."
                      : `Regular listing — your $6 a month is paid through ${billing.paid_through.slice(0, 10)}. If the $6 is late, your listings pause until you pay. Pay and they go back up right away.`}
                  </p>
                </div>
              )}
              {listings.map((l) => {
                const d = draftFor(l);
                return (
                  <article key={l.id} className="border border-paper/25 px-5 py-6 sm:px-7">
                    <div className="flex flex-wrap items-baseline justify-between gap-3">
                      <h3 className="font-display text-[1.35rem] font-semibold text-paper">{l.listing.name}</h3>
                      <span className="label text-paper">
                        {l.status === "live" ? "Live" : l.status === "paused" ? "Paused — $6 is late" : "Pending"}
                        {" · "}
                        {l.plan === "founding" ? "Founding" : "Regular"}
                      </span>
                    </div>
                    <p className="mt-3 text-[1rem] leading-relaxed text-paper">
                      Views {l.stats.views} · Clicks {l.stats.clicks} · Yay {l.stats.yay} · Nay{" "}
                      {l.stats.nay} · Skipped {l.stats.skips}
                    </p>
                    {l.stats.notes.length > 0 && (
                      <ul className="mt-3 flex flex-col gap-2">
                        {l.stats.notes.map((n, i) => (
                          <li key={i} className="text-[0.97rem] leading-relaxed text-paper">
                            &ldquo;{n}&rdquo;
                          </li>
                        ))}
                      </ul>
                    )}

                    <div className="mt-7 flex flex-col gap-5">
                      <p className="label text-lime/80">Edit this listing</p>
                      <div className="grid gap-5 sm:grid-cols-2">
                        <label className="flex flex-col gap-3">
                          <span className="label text-paper">Product name</span>
                          <input value={d.product} onChange={(e) => setDraft(l.id, { product: e.target.value.slice(0, 120) })} className="field" />
                        </label>
                        <label className="flex flex-col gap-3">
                          <span className="label text-paper">Product link</span>
                          <input value={d.link} onChange={(e) => setDraft(l.id, { link: e.target.value.slice(0, 300) })} placeholder="https://" className="field" />
                        </label>
                      </div>
                      <label className="flex flex-col gap-3">
                        <span className="label text-paper">Picture or logo link</span>
                        <input value={d.image_url} onChange={(e) => setDraft(l.id, { image_url: e.target.value.slice(0, 300) })} placeholder="https://…/your-picture.png" className="field" />
                      </label>
                      <label className="flex flex-col gap-3">
                        <span className="label text-paper">Headline</span>
                        <input value={d.headline} onChange={(e) => setDraft(l.id, { headline: e.target.value.slice(0, 120) })} className="field" />
                      </label>
                      <label className="flex flex-col gap-3">
                        <span className="label text-paper">Ad line</span>
                        <textarea rows={2} value={d.ad_line} onChange={(e) => setDraft(l.id, { ad_line: e.target.value.slice(0, 600) })} className="field resize-none" />
                      </label>
                      <div className="grid gap-5 sm:grid-cols-2">
                        <label className="flex flex-col gap-3">
                          <span className="label text-paper">Fundraiser link</span>
                          <input value={d.fundraiser_link} onChange={(e) => setDraft(l.id, { fundraiser_link: e.target.value.slice(0, 300) })} placeholder="https://" className="field" />
                        </label>
                        <label className="flex flex-col gap-3">
                          <span className="label text-paper">Fundraiser line</span>
                          <input value={d.fundraiser_line} onChange={(e) => setDraft(l.id, { fundraiser_line: e.target.value.slice(0, 200) })} className="field" />
                        </label>
                      </div>
                      <div>
                        <button
                          type="button"
                          onClick={() => void saveEdit(l)}
                          className="label rounded-full border border-lime/60 px-6 py-3.5 text-lime transition hover:bg-lime hover:text-[#08090a]"
                        >
                          Save my changes
                        </button>
                        {editSaved[l.id] && (
                          <p className="mt-3 text-[0.95rem] text-lime/80">Saved — your listing is updated.</p>
                        )}
                      </div>
                    </div>

                    <div className="mt-8 border-t border-paper/15 pt-6">
                      <p className="label text-paper">Request a refund</p>
                      <p className="mt-3 max-w-[62ch] text-[0.95rem] leading-relaxed text-paper">
                        The $19 founding fee and the $16 admittance fee are non-refundable once
                        your listing goes live. If your listing never went live because of an error
                        on Gatebreaker&rsquo;s side, you get a full refund. To request one, tell us
                        why — Jen reads every one, and she needs to know what went wrong so she
                        can fix it and make Gatebreaker better for founders. A refund without a
                        reason does not help anyone.
                      </p>
                      {refundSent[l.id] ? (
                        <p className="mt-4 text-[0.95rem] text-lime/80">
                          Thanks — your refund request is in, with your reason. Jen reads it.
                        </p>
                      ) : (
                        <div className="mt-4 flex flex-col gap-3">
                          <label className="flex flex-col gap-3">
                            <span className="label text-paper">Why do you want a refund? (required)</span>
                            <textarea
                              rows={3}
                              value={refundReason[l.id] || ""}
                              onChange={(e) => setRefundReason((r) => ({ ...r, [l.id]: e.target.value.slice(0, 2000) }))}
                              placeholder="Tell us what went wrong…"
                              className="field resize-none"
                            />
                          </label>
                          {refundError[l.id] && (
                            <p className="text-[0.95rem] text-paper">{refundError[l.id]}</p>
                          )}
                          <div>
                            <button
                              type="button"
                              onClick={() => void requestRefund(l)}
                              className="label rounded-full border border-paper/20 px-6 py-3.5 text-paper transition hover:border-lime/60 hover:text-lime"
                            >
                              Send my refund request
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  </article>
                );
              })}
            </>
          )}
        </div>
      </div>
    </section>
  );
}

function Footer() {
  return (
    <footer className="border-t border-paper/15">
      <div className="mx-auto max-w-[1240px] px-5 py-12 sm:px-8 sm:py-14">
        <div className="flex flex-col gap-8 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <Wordmark className="text-[15px] tracking-[0.28em] text-paper" />
            <p className="mt-4 max-w-[34ch] text-[0.95rem] leading-relaxed text-paper">
              A launch platform for new founders and creators. Show your work without paying the ad
              gate.
            </p>
            <p className="mt-4 max-w-[42ch] text-[0.95rem] leading-relaxed text-paper">
              Gatebreaker does not collect or keep founders&rsquo; data — they keep it. Gatebreaker
              takes no cut and no tie. Only members get an ad. Contact: {GATEBREAKER_EMAIL}.
            </p>
          </div>
          <nav className="flex flex-wrap gap-x-8 gap-y-3">
            {NAV.map((item) => (
              <a
                key={item.href}
                href={item.href}
                className="label text-paper transition hover:text-paper"
              >
                {item.label}
              </a>
            ))}
            <a href="/terms" className="label text-paper transition hover:text-paper">
              Terms
            </a>
            <a href="/privacy" className="label text-paper transition hover:text-paper">
              Privacy
            </a>
          </nav>
        </div>
        <div className="mt-12 flex flex-col gap-3 border-t border-paper/15 pt-6 sm:flex-row sm:items-center sm:justify-between">
          <span className="label text-paper">© 2026 The Gatebreaker</span>
          <span className="label text-paper">Founding $19 once, for life · Regular $16 admittance, then $6/month</span>
        </div>
      </div>
    </footer>
  );
}
