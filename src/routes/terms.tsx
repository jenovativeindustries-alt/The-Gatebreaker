import { createFileRoute } from "@tanstack/react-router";

// Terms of Service — plain English, short, readable. Not legalese. This is
// a small founder platform, not a big company. Linked from the footer and the
// Get Listed form.

export const Route = createFileRoute("/terms")({
  component: Terms,
});

function Terms() {
  return (
    <div className="min-h-dvh bg-ink">
      <header className="border-b border-paper/15 bg-ink/75">
        <div className="mx-auto flex max-w-[1240px] items-center justify-between px-5 py-4 sm:px-8">
          <a href="/" className="font-display text-[13px] font-extrabold uppercase tracking-[0.3em] text-paper">
            Gatebreaker
          </a>
          <a href="/" className="label text-paper transition hover:text-lime">
            Back to the site
          </a>
        </div>
      </header>
      <main className="mx-auto max-w-[820px] px-5 py-16 sm:px-8 sm:py-24">
        <p className="label text-lime/80">Terms of Service</p>
        <h1 className="mt-4 font-display text-[clamp(1.85rem,4.4vw,3.15rem)] font-semibold leading-[1.04] tracking-[-0.035em] text-paper">
          The terms, in plain English.
        </h1>
        <p className="mt-6 text-[1.1rem] leading-[1.75] text-paper">
          Last updated 4 December 2026. Gatebreaker is a launch platform for founders, creators,
          and new business owners who do not have the money to launch or advertise. These are the
          terms for listing here.
        </p>

        <section className="mt-12">
          <h2 className="font-display text-[1.5rem] font-semibold text-paper">What Gatebreaker is</h2>
          <p className="mt-4 text-[1.1rem] leading-[1.75] text-paper">
            A place to list and show your app or product in front of real people, without paying
            the ad gate. The ad is the content. Watching is free — you only pay to list and build.
          </p>
        </section>

        <section className="mt-12">
          <h2 className="font-display text-[1.5rem] font-semibold text-paper">Pricing</h2>
          <p className="mt-4 text-[1.1rem] leading-[1.75] text-paper">
            Founding listing: $19 one time, for life — for the first 200 founding listings. After
            the first 200, a regular listing starts with a $16 one-time admittance fee, then $6 a
            month. One ad per product, up to three products per listing. Each ad can have up to
            three AI-painted images. Extra ads beyond three are $5 each.
          </p>
          <p className="mt-4 text-[1.1rem] leading-[1.75] text-paper">
            Pay through Cash App to $Jenovate. Put your business name in the note so we know it
            is you. Nothing goes live until your payment is confirmed.
          </p>
        </section>

        <section className="mt-12">
          <h2 className="font-display text-[1.5rem] font-semibold text-paper">No cut of your sales</h2>
          <p className="mt-4 text-[1.1rem] leading-[1.75] text-paper">
            It is a flat fee. Gatebreaker does not take a percentage of anything you sell.
          </p>
        </section>

        <section className="mt-12">
          <h2 className="font-display text-[1.5rem] font-semibold text-paper">Your listing is your responsibility</h2>
          <p className="mt-4 text-[1.1rem] leading-[1.75] text-paper">
            What you list has to be real, and what you say about it has to be true. Your product,
            your claims, your links, your fundraiser — those are yours. Gatebreaker does not check
            your product for you, and it is not responsible for what you sell or what you promise.
          </p>
        </section>

        <section className="mt-12">
          <h2 className="font-display text-[1.5rem] font-semibold text-paper">If your $6 a month is late, your listings pause</h2>
          <p className="mt-4 text-[1.1rem] leading-[1.75] text-paper">
            Regular listings run on $6 a month. Cash App cannot bill automatically yet, so you pay
            it by hand each month. If your $6 is late, ALL of your listings pause until you pay.
            Pay and they go back up right away. There is no grace period. Founding listings ($19
            once, for life) never pause — they are yours for life.
          </p>
          <p className="mt-4 text-[1.1rem] leading-[1.75] text-paper">
            Why: Gatebreaker is run by one founder, and the $6 a month is what keeps the site
            running so your ad stays up. If a payment is missed, your listings pause until you pay
            — not to punish you, but because the site only stays up if the founders using it keep
            it up. Pay and you are back up right away.
          </p>
        </section>

        <section className="mt-12">
          <h2 className="font-display text-[1.5rem] font-semibold text-paper">Cancel anytime</h2>
          <p className="mt-4 text-[1.1rem] leading-[1.75] text-paper">
            Email g8tebreaker@gmail.com or use the form on the site and say cancel. We will take
            your listing down. No hassle, no hunting for a button, no runaround. You stop paying,
            we stop listing.
          </p>
        </section>

        <section className="mt-12">
          <h2 className="font-display text-[1.5rem] font-semibold text-paper">Refunds</h2>
          <p className="mt-4 text-[1.1rem] leading-[1.75] text-paper">
            The $19 founding fee and the $16 admittance fee are non-refundable once your listing
            goes live — they are one-time listing fees. If your listing never goes live because of
            an error on Gatebreaker&rsquo;s side, you get a full refund. The $6 a month is
            cancel-anytime: no refund for the month already paid, and no further charges.
          </p>
          <p className="mt-4 text-[1.1rem] leading-[1.75] text-paper">
            To request a refund, tell us why — we need to know what went wrong so we can fix it.
            A refund request without a reason does not go through. Use the refund form in My
            listings, or email g8tebreaker@gmail.com with your business name and the reason.
          </p>
          <p className="mt-4 text-[1.1rem] leading-[1.75] text-paper">
            Why: if you want a refund, tell us why. Jen reads every one. She needs to know what
            went wrong so she can fix it and make Gatebreaker better for founders. A refund
            without a reason does not help anyone — it just leaves the problem there for the next
            founder.
          </p>
        </section>

        <section className="mt-12">
          <h2 className="font-display text-[1.5rem] font-semibold text-paper">Bad listings come down</h2>
          <p className="mt-4 text-[1.1rem] leading-[1.75] text-paper">
            Gatebreaker can remove a listing that is spam, a scam, illegal, or not what it claims
            to be. Visitors can report a listing from the card. A report only flags it for review
            — it does not take the listing down on its own.
          </p>
        </section>

        <section className="mt-12">
          <h2 className="font-display text-[1.5rem] font-semibold text-paper">Contact</h2>
          <p className="mt-4 text-[1.1rem] leading-[1.75] text-paper">
            Email g8tebreaker@gmail.com for anything — a question, a cancel, a refund, a fix, or
            a removal.
          </p>
        </section>
      </main>
      <footer className="border-t border-paper/15">
        <div className="mx-auto flex max-w-[1240px] flex-col gap-3 px-5 py-8 sm:px-8">
          <span className="label text-paper">© 2026 The Gatebreaker</span>
          <a href="/privacy" className="label text-paper transition hover:text-lime">
            Privacy Policy
          </a>
        </div>
      </footer>
    </div>
  );
}
