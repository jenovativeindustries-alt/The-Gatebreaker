// Gatebreaker listings — the real feed.
// Real listings live here, in the repo, in the open. No database, no auto-publish.
// A founder submits, Jen sees it in g8tebreaker@gmail.com, the founder pays
// $19 once via business Cash App (cash.app/$Jenovate), then Muse adds the card
// here, marks it real, and redeploys. Nothing publishes itself.
// Examples stay marked EXAMPLE until a real listing replaces them.

export type Listing = {
  id?: string; // live listings from D1 carry their submission id; static cards do not
  name: string;
  line: string;
  tag: string;
  link?: string;
  added: string; // ISO date, newest first in the feed
  real: boolean;
  fundraiserLink?: string;
  fundraiserLine?: string;
  fundraiserGoal?: string;
  fundraiserPurpose?: string;
};

export const TAGS = ["Finance", "Health", "Social", "Media", "Photography", "Tools"] as const;

export const SHOWCASE: Listing[] = [
  { name: "Halo Ledger", line: "Bookkeeping that reads like a ledger, not a dashboard.", tag: "Finance", added: "2026-12-01", real: false },
  { name: "Cadence", line: "Habit tracking without the streak guilt.", tag: "Health", added: "2026-12-01", real: false },
  { name: "The Long Table", line: "Dinner for six, planned in four taps.", tag: "Social", added: "2026-12-01", real: false },
  { name: "Paperweight", line: "Press kits for indie filmmakers.", tag: "Media", added: "2026-12-01", real: false },
  { name: "Northlight", line: "Culls a wedding shoot in one pass.", tag: "Photography", added: "2026-12-01", real: false },
  { name: "Signal Desk", line: "One inbox for every support channel.", tag: "Tools", added: "2026-12-01", real: false },
];

// Gatebreaker's own fundraiser — the FIRST ad in the feed. It is a real ad
// card, just like a founder ad: the fundraiser box is pinned to the top of
// the card, the ad content explains Gatebreaker, and it carries the same
// Skip / Yay / Nay / feedback controls. Donations go straight to Jen's
// business Cash App, cash.app/$Jenovate. Gatebreaker stores no money.
export const GATEBREAKER_FUNDRAISER: Listing = {
  name: "Gatebreaker",
  line: "The ad is the content. Indie apps get listed for $19 once, for life (first 200). Watching is free.",
  tag: "Tools",
  added: "2026-12-04",
  real: true,
  fundraiserLink: "https://cash.app/$Jenovate",
  fundraiserLine:
    "This fundraiser grows Gatebreaker and Jenovative Industries, so it can provide more — and it branches out to the other apps and projects. Funds that come from Gatebreaker go into Gatebreaker.",
};

// Pinned ads — always the first cards in the feed, in this order, exempt
// from shuffling and from the interest-picker reorder. Gatebreaker's own
// fundraiser is first. Grammaculate Conception goes second here LATER, only
// when Jen says she is ready — do not add it before then.
export const PINNED_LISTINGS: Listing[] = [GATEBREAKER_FUNDRAISER];

// Real, paying listings go here. Example shape — keep it, do not invent a customer:
// { name: "Dear Santa", line: "…", tag: "Social", link: "https://…", added: "2026-12-04", real: true,
//   fundraiserLink: "https://ko-fi.com/…", fundraiserLine: "Help us …" },
export const REAL_LISTINGS: Listing[] = [];

export const ALL_LISTINGS: Listing[] = [GATEBREAKER_FUNDRAISER, ...REAL_LISTINGS, ...SHOWCASE];
