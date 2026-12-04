// Payment chain messages — Jen's exact words, read aloud to her on 2026-12-02.
// Do NOT reword them here. They go out as part of the publish flow: the
// cron worker (Muse's 5-minute Cash App payment check) sends them to the
// founder once a payment is confirmed. The publish endpoint returns them so
// the worker sends exactly these words, nothing invented.
// NOTE: message 3 was written for the old pay-first-then-send-details flow.
// The submit-first flow now has the founder's details already; Jen may want
// to revise message 3 later — but only she changes the wording.

// 1 — sent when a founder says "I want in" (payment details). Kept here so
// the worker and the site agree on the exact words.
export const PAYMENT_DETAILS_MESSAGE =
  "You're in. Here's how to pay. Send 19 dollars one time, that's the founding listing, first 200 founders, for life — or after the first 200, a 16 dollar one-time admittance fee, then 6 dollars a month. Pay through Cash App to $Jenovate. Put your business name in the note so we know it's you. Once the payment lands, your listing goes live.";

// 2 — sent once the payment is confirmed and the listing is published.
export const PAYMENT_CONFIRMED_MESSAGE =
  "Payment received, thank you. Your listing is next. We'll get it up for you.";

// 3 — sent after confirmation, asking for the details to build the card.
export const NEXT_STEPS_MESSAGE =
  "Send us your business name, what you sell, your product link, and your logo or pictures, and we'll build your card.";
