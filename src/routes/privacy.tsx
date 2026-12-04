import { createFileRoute } from "@tanstack/react-router";

// Privacy Policy — plain English, short, readable. Linked from the footer
// and the Get Listed form.

export const Route = createFileRoute("/privacy")({
  component: Privacy,
});

function Privacy() {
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
        <p className="label text-lime/80">Privacy Policy</p>
        <h1 className="mt-4 font-display text-[clamp(1.85rem,4.4vw,3.15rem)] font-semibold leading-[1.04] tracking-[-0.035em] text-paper">
          Your data stays yours.
        </h1>
        <p className="mt-6 text-[1.1rem] leading-[1.75] text-paper">
          Last updated 4 December 2026. Gatebreaker does not collect or keep founders&rsquo;
          data — they keep it. This page says what is collected, what it is used for, and how to
          ask for it to be removed.
        </p>

        <section className="mt-12">
          <h2 className="font-display text-[1.5rem] font-semibold text-paper">What is collected</h2>
          <p className="mt-4 text-[1.1rem] leading-[1.75] text-paper">
            When you list, we collect what you put in the form: your business name, your email,
            your product name, your product link, your one-line description, and any fundraiser
            link and line you add. When you pay, Cash App handles the money — Gatebreaker sees
            your business name, the amount, and the payment reference from Cash App. It does not
            see your Cash App password, your bank details, or your card.
          </p>
          <p className="mt-4 text-[1.1rem] leading-[1.75] text-paper">
            When you visit, we count views and clicks on listings so founders can see how their
            ad is doing. Those counts are totals — they are not attached to who you are, and we
            do not track you across the web.
          </p>
        </section>

        <section className="mt-12">
          <h2 className="font-display text-[1.5rem] font-semibold text-paper">What is NOT collected or sold</h2>
          <p className="mt-4 text-[1.1rem] leading-[1.75] text-paper">
            Your data is not sold. Not to advertisers, not to data brokers, not to anyone. There
            are no accounts here, so no passwords are stored. Your votes and notes on ad cards
            live in your own browser unless you send them in.
          </p>
        </section>

        <section className="mt-12">
          <h2 className="font-display text-[1.5rem] font-semibold text-paper">How your data is used</h2>
          <p className="mt-4 text-[1.1rem] leading-[1.75] text-paper">
            To show your listing on The Shelf. To confirm your payment and put your listing live.
            To email you when your listing goes live. To show you your own listing&rsquo;s views,
            clicks, and feedback when you look them up. That is all.
          </p>
        </section>

        <section className="mt-12">
          <h2 className="font-display text-[1.5rem] font-semibold text-paper">How to ask for removal</h2>
          <p className="mt-4 text-[1.1rem] leading-[1.75] text-paper">
            Email g8tebreaker@gmail.com and ask to be removed. We will take your listing down and
            delete your details. You can also cancel the same way — email and say cancel.
          </p>
        </section>

        <section className="mt-12">
          <h2 className="font-display text-[1.5rem] font-semibold text-paper">Contact</h2>
          <p className="mt-4 text-[1.1rem] leading-[1.75] text-paper">
            Email g8tebreaker@gmail.com for anything about your data.
          </p>
        </section>
      </main>
      <footer className="border-t border-paper/15">
        <div className="mx-auto flex max-w-[1240px] flex-col gap-3 px-5 py-8 sm:px-8">
          <span className="label text-paper">© 2026 The Gatebreaker</span>
          <a href="/terms" className="label text-paper transition hover:text-lime">
            Terms of Service
          </a>
        </div>
      </footer>
    </div>
  );
}
