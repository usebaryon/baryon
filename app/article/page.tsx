import type { Metadata } from "next";
import Image, { type StaticImageData } from "next/image";
import Link from "next/link";
import type { ReactNode } from "react";
import { Go, Lbl, Nudge } from "@/components/Btn";
import { Footer, Header } from "@/components/Chrome";
import { PageHero, Paper } from "@/components/PageHero";
import { PageTransition } from "@/components/PageTransition";
import { SOCIALS } from "@/lib/social";
import contractAnswers from "@/public/article/contract-answers.webp";
import cover from "@/public/article/cover.webp";
import oneOrder from "@/public/article/one-order.webp";
import oneWeekday from "@/public/article/one-weekday.webp";

const TITLE = "The agent that can trade but can't withdraw";
const ABOUT = "How BARYON works: three AI agents inside a stock vault you own, one order from your words to the trade, and the four limits the contract keeps.";
const PUBLISHED = "2026-12-28";
const SITE = process.env.NEXT_PUBLIC_SITE_URL || "https://usebaryon.com";

export const metadata: Metadata = {
  title: TITLE,
  description: ABOUT,
  alternates: { canonical: "/article" },
  openGraph: { type: "article", title: TITLE, description: ABOUT, url: "/article", publishedTime: PUBLISHED },
  twitter: { card: "summary_large_image", title: TITLE, description: ABOUT },
};

const ORDERS = ["Sell $200 of TSLA if it goes above $450.", "Buy $100 of QQQ whenever the Researcher says accumulate.", "Buy $25 of SPY every week.", "Keep 40% SPY, 30% QQQ, 30% USDG."];

const LIMITS: [string, string][] = [
  ["Stocks", "The ones the agents may trade. Everything else is closed to them."],
  ["Size per trade", "The most a single trade can move."],
  ["Daily budget", "The most all agent trades together can move in one day."],
  ["Price band", "How far a fill may sit from the pool's 30-minute average price, 5% at the very most."],
];

function Part({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-5" data-reveal>
      <h2 className="display mt-6 text-[clamp(28px,3.2vw,40px)]">{title}</h2>
      {children}
    </section>
  );
}

/** Pictures run wider than the text on large screens. */
function Plate({ src, alt }: { src: StaticImageData; alt: string }) {
  return (
    <figure className="-mx-3 my-6 sm:mx-0 lg:-mx-[110px]" data-reveal>
      <Image src={src} alt={alt} sizes="(min-width: 1024px) 940px, 100vw" className="h-auto w-full rounded-[var(--radius-card)]" />
    </figure>
  );
}

function Agent({ q, name, children }: { q: string; name: string; children: ReactNode }) {
  return (
    <li className={`${q} flex gap-4`}>
      <i className="dot mt-[0.6em] shrink-0" aria-hidden="true" />
      <p>
        <strong className="font-semibold">{name}</strong> {children}
      </p>
    </li>
  );
}

export default function ArticlePage() {
  const x = SOCIALS.find((s) => s.kind === "x");
  const ld = { "@context": "https://schema.org", "@type": "Article", headline: TITLE, description: ABOUT, datePublished: PUBLISHED, image: `${SITE}/article/opengraph-image.jpg`, author: { "@type": "Organization", name: "BARYON", url: SITE } };
  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(ld) }} />
      <Header />
      <PageTransition>
        <main className="page flex flex-1 flex-col bg-void">
          <PageHero
            orbit={false}
            eyebrow="The article"
            title="The agent that can trade"
            muted="but can’t withdraw."
            lede={
              <>
                <time dateTime={PUBLISHED}>December 28, 2026</time>, a 4 minute read
              </>
            }
          >
            <Image src={cover} alt="The BARYON mark as the handwheel of a round steel vault door." priority sizes="(min-width: 1320px) 1256px, 100vw" className="h-auto w-full rounded-[var(--radius-card)] sm:rounded-[var(--radius-panel)]" />
          </PageHero>
          <Paper>
            <article className="mx-auto flex w-full max-w-[720px] flex-col gap-5 px-5 pb-28 pt-16 text-[18px] leading-[1.65] sm:pt-20 lg:text-[19px]">
              <p className="text-[clamp(21px,2vw,25px)] leading-[1.45]">Hand a trading agent your wallet and you have handed it everything. It can buy the stock you asked for. It can also send your whole balance somewhere else, because the key it holds does both.</p>
              <p>With BARYON we settled what the key is allowed to do first, and built the agents second.</p>
              <p>The result is a vault of tokenized US stocks that you own, with three AI agents working inside it. They buy and sell the stocks you picked, up to the amounts you set. They have no way to withdraw. Only you can do that.</p>

              <Part title="Why three agents">
                <p>A baryon is a particle made of three quarks bound together. The proton is one, and so is the neutron. You never find one of those quarks out on its own. It seemed like a good model for a trading desk: three separate jobs, held together by one vault.</p>
                <ul className="flex flex-col gap-5">
                  <Agent q="q-r" name="The Researcher">
                    reads the news every weekday, before the US market opens, and writes a brief. Each stock gets a stance: accumulate, hold, trim or watch. The Researcher never trades. The vault contract doesn&apos;t even have a role for it.
                  </Agent>
                  <Agent q="q-g" name="The Trader">
                    follows your rules. You write them in plain words, and it checks them against live prices every 15 minutes.
                  </Agent>
                  <Agent q="q-b" name="The Saver">
                    does the patient work. It buys a fixed amount on a schedule, or keeps your vault at the mix you chose.
                  </Agent>
                </ul>
              </Part>
              <Plate src={oneWeekday} alt="Timeline of one weekday in UTC. The Researcher writes one brief at 12:30, before the US market opens. The Trader checks prices 96 times. The Saver makes one scheduled $25 buy of SPY." />

              <Part title="One order, from your words to the trade">
                <p>Say you write this:</p>
                <blockquote className="sheet display px-6 py-6 text-[clamp(22px,2.4vw,28px)] !leading-[1.2]">Buy $50 of NVDA when it is 4% under its day average. At most once a day.</blockquote>
                <p>The Trader reads it back to you as a precise order. If it&apos;s right, you sign it with your wallet. The signature proves the order came from the vault&apos;s owner, so nobody else can add one. It moves no money.</p>
                <p>From then on, the desk checks the price every 15 minutes. When NVDA falls far enough, the Trader sends a $50 buy. Ten cents is the fee, $49.90 buys the stock, and the NVDA lands in your vault. Your desk log gets a new line with the trade and the reason for it.</p>
              </Part>
              <Plate src={oneOrder} alt="Worked example. NVDA falls to 4% under its day average and the Trader buys. The vault spends $50.00: a $0.10 fee and $49.90 of NVDA." />
              <p>If a trade would break one of your limits, it waits, and the log says why.</p>
              <p>A few other orders that work:</p>
              <ul className="flex flex-col gap-2.5">
                {ORDERS.map((o) => (
                  <li key={o} className="sheet px-5 py-3.5 text-[17px]">
                    {o}
                  </li>
                ))}
              </ul>

              <Part title="Four limits, kept by the contract">
                <p>You set four limits when you open a vault, and you can change them whenever you like.</p>
                <dl className="flex flex-col divide-y divide-rule border-y border-rule">
                  {LIMITS.map(([k, v]) => (
                    <div key={k} className="grid gap-1 py-4 sm:grid-cols-[180px_1fr] sm:gap-6">
                      <dt className="font-semibold">{k}</dt>
                      <dd className="text-graphite/75">{v}</dd>
                    </div>
                  ))}
                </dl>
                <p>These limits live in the vault contract, outside the AI. An agent can misread a headline or misjudge a rule, and the contract still checks the same four things on every trade. If one of them fails, the trade is rejected and nothing moves.</p>
              </Part>
              <Plate src={contractAnswers} alt="Six requests from the agents meet the vault contract. A $50 buy inside the limits passes. An unlisted stock, an oversized trade, going past the daily budget, a price outside the band and a withdrawal are all refused." />

              <Part title="The off switch">
                <p>One button turns the agents off. It removes their key from your vault, and from that block on no agent trade can go through. The same button turns them back on.</p>
                <p>You can withdraw at any time, with the agents on or off.</p>
                <p>We can&apos;t reach into your vault either. The BARYON team can change the terms offered to vaults opened later. In a vault that already exists, only the owner can change the limits, the stocks or the agents.</p>
              </Part>

              <Part title="What it costs">
                <p>The fee is 0.20% of each agent trade, paid in USDG. Opening a vault, depositing and withdrawing cost only network gas. The fee is written into your vault when you open it, and the contract doesn&apos;t allow any vault to charge more than 0.50%.</p>
              </Part>

              <Part title="Try it with pretend money">
                <p>The practice vault opens in your browser with 1,000 pretend USDG and live prices. It uses the same order logic and the same 0.20% fee, with $100 per trade and $300 per day as its limits. You don&apos;t need a wallet or an account.</p>
                <p>Write an order, then watch what the desk does with it.</p>
              </Part>

              <Part title="What comes next">
                <p>
                  The Researcher is already at work, with a new brief every weekday. Next is launch: vaults open, and the Trader and the Saver go to work inside them.
                  {x ? (
                    <>
                      {" "}
                      You&apos;ll hear about it first on X, at{" "}
                      <a className="link" href={x.href} target="_blank" rel="noreferrer">
                        {x.handle}
                      </a>
                      .
                    </>
                  ) : null}
                </p>
                <p className="display text-[clamp(24px,2.6vw,32px)] !leading-[1.15]">Three agents do the work. You hold the only key that opens the door.</p>
                <div className="mt-3 flex flex-wrap gap-3">
                  <Link href="/demo" className="btn btn-ink has-go">
                    <Lbl>Try the practice vault</Lbl>
                    <Go />
                  </Link>
                  <Link href="/brief" className="btn btn-line">
                    <Lbl>Read the brief</Lbl>
                    <Nudge />
                  </Link>
                </div>
              </Part>
            </article>
            <Footer />
          </Paper>
        </main>
      </PageTransition>
    </>
  );
}
