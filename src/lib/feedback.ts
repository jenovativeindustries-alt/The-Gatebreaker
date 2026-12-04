// Viewer feedback for Gatebreaker ad cards — Skip, Yay/Nay, and
// "What did you think of this ad?" notes.
//
// Stored in the visitor's own browser (localStorage) until a backend exists.
// That means the counts on a card are per-browser for now: they reflect what
// this visitor did, not every visitor. Nothing here is sent anywhere, and no
// account, payment, or backend is involved. True totals across all visitors
// come when the database step lands.

export type Vote = "yay" | "nay" | null;

export type ListingStats = {
  yay: number;
  nay: number;
  // Skipped AFTER watching/listening to a little bit of the ad — not a flick
  // past at once. An instant skip collapses the card but does not add here.
  skip: number;
  notes: string[];
};

export type MyCardState = {
  vote: Vote;
  skipped: boolean;
  skipAfterListen: boolean;
};

export type FeedbackStore = {
  stats: Record<string, ListingStats>;
  mine: Record<string, MyCardState>;
};

const KEY = "gatebreaker-feedback-v1";

export function slugify(name: string): string {
  return (
    name
      .toLowerCase()
      .trim()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "") || "listing"
  );
}

function emptyStats(): ListingStats {
  return { yay: 0, nay: 0, skip: 0, notes: [] };
}

function emptyMine(): MyCardState {
  return { vote: null, skipped: false, skipAfterListen: false };
}

export function loadStore(): FeedbackStore {
  if (typeof window === "undefined") return { stats: {}, mine: {} };
  try {
    const raw = window.localStorage.getItem(KEY);
    if (!raw) return { stats: {}, mine: {} };
    const parsed = JSON.parse(raw) as FeedbackStore;
    return { stats: parsed.stats ?? {}, mine: parsed.mine ?? {} };
  } catch {
    return { stats: {}, mine: {} };
  }
}

function saveStore(store: FeedbackStore) {
  try {
    window.localStorage.setItem(KEY, JSON.stringify(store));
  } catch {
    // Private mode, full storage, or storage off — votes just don't persist.
  }
}

export function getStats(store: FeedbackStore, slug: string): ListingStats {
  return store.stats[slug] ?? emptyStats();
}

export function getMine(store: FeedbackStore, slug: string): MyCardState {
  return store.mine[slug] ?? emptyMine();
}

// Toggle a Yay/Nay vote. Tapping the same button again removes the vote;
// switching moves it from one side to the other.
export function setVote(store: FeedbackStore, slug: string, vote: "yay" | "nay"): FeedbackStore {
  const next: FeedbackStore = { stats: { ...store.stats }, mine: { ...store.mine } };
  const s = { ...getStats(next, slug) };
  const m = { ...getMine(next, slug) };
  if (m.vote === vote) {
    if (vote === "yay") s.yay = Math.max(0, s.yay - 1);
    else s.nay = Math.max(0, s.nay - 1);
    m.vote = null;
  } else {
    if (m.vote === "yay") s.yay = Math.max(0, s.yay - 1);
    if (m.vote === "nay") s.nay = Math.max(0, s.nay - 1);
    if (vote === "yay") s.yay += 1;
    else s.nay += 1;
    m.vote = vote;
  }
  next.stats[slug] = s;
  next.mine[slug] = m;
  saveStore(next);
  return next;
}

// Record a skip. afterListen = the viewer had the card in front of them for a
// little bit before skipping, rather than flicking past at once.
export function setSkipped(store: FeedbackStore, slug: string, afterListen: boolean): FeedbackStore {
  const next: FeedbackStore = { stats: { ...store.stats }, mine: { ...store.mine } };
  const s = { ...getStats(next, slug) };
  const m = { ...getMine(next, slug) };
  if (!m.skipped) {
    if (afterListen) s.skip += 1;
    m.skipped = true;
    m.skipAfterListen = afterListen;
  }
  next.stats[slug] = s;
  next.mine[slug] = m;
  saveStore(next);
  return next;
}

export function undoSkip(store: FeedbackStore, slug: string): FeedbackStore {
  const next: FeedbackStore = { stats: { ...store.stats }, mine: { ...store.mine } };
  const s = { ...getStats(next, slug) };
  const m = { ...getMine(next, slug) };
  if (m.skipped) {
    if (m.skipAfterListen) s.skip = Math.max(0, s.skip - 1);
    m.skipped = false;
    m.skipAfterListen = false;
  }
  next.stats[slug] = s;
  next.mine[slug] = m;
  saveStore(next);
  return next;
}

export function addNote(store: FeedbackStore, slug: string, text: string): FeedbackStore {
  const clean = text.trim().slice(0, 300);
  if (!clean) return store;
  const next: FeedbackStore = { stats: { ...store.stats }, mine: { ...store.mine } };
  const s = { ...getStats(next, slug), notes: [...getStats(next, slug).notes, clean] };
  next.stats[slug] = s;
  saveStore(next);
  return next;
}
