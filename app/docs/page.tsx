import type { Metadata } from "next";
import Link from "next/link";
import { Go, Lbl } from "@/components/Btn";
import { Footer, Header } from "@/components/Chrome";
import { PageTransition } from "@/components/PageTransition";
import { PageHero, Paper } from "@/components/PageHero";
import { Toc } from "@/components/Toc";
import { FACTORY, explorer } from "@/lib/chain";
import { MARKETS } from "@/lib/markets";
import { fmtTokens, TIERS } from "@/lib/tiers";

export const metadata: Metadata = {
  title: "How it works",
  description:
    "How a BARYON vault works: what the three agents do, the limits the contract enforces, how orders are written and what it costs.",
  alternates: { canonical: "/docs" },
};

const FEE = Number(process.env.NEXT_PUBLIC_FEE_BPS ?? 20) / 100;
const TOKEN_CA = process.env.NEXT_PUBLIC_TOKEN_CA;
const BOT = process.env.NEXT_PUBLIC_TELEGRAM_BOT?.replace(/^@/, "");

const ORDERS = [
  [
    "Buy $50 of NVDA when it is 4% under its day average. At most once a day.",
    "Trader · rule",
    "q-g",
  ],
  ["Sell $200 of TSLA if it goes above $450.", "Trader · rule", "q-g"],
  [
    "Buy $100 of QQQ whenever the Researcher says accumulate.",
    "Trader · rule",
    "q-g",
  ],
  ["$25 of SPY every week.", "Saver · repeating buy", "q-b"],
];

const FAQ = [
  [
    "Who holds the money?",
    "Your vault does, and you own it. It is a small contract made for you by the BARYON factory. The agents sign trades with a key the vault knows, but the contract only lets that key swap inside the vault. Withdrawing is an owner-only function.",
  ],
  [
    "What stops a bad trade?",
    "Four checks in the contract, on every trade: the stock must be on your list, the trade must fit your size per trade, the day's total must fit your daily budget, and the price must sit within your band around the pool's 30-minute average. A trade that fails any check is rejected on-chain and nothing moves.",
  ],
  [
    "How do I stop the agents?",
    "Switch them off in the app. That clears the executor on your vault, and from that block on no agent trade can go through. Switching them back on is the same button.",
  ],
  [
    "Where do prices come from?",
    "From the Uniswap v3 pools on Robinhood Chain that pair each stock token with USDG. The agents swap in the same pools, so the price they check is the price they trade at. The site reads the pools every second or two, and a price on the page changes as soon as its pool does.",
  ],
  [
    "Can the BARYON team change my vault?",
    "No. The factory admin can only change the terms offered to vaults opened later: the default agent key, the treasury and the fee, which the contract caps at 0.50%. Vaults that already exist keep their own settings.",
  ],
  [
    "Is the brief advice?",
    "No. It describes what happened in the market and how each stock looks against its own recent price. Your orders decide what happens in your vault.",
  ],
];

export default function DocsPage() {
  const toc: [string, string][] = [
    ["vault", "The vault"],
    ["orders", "Writing orders"],
    ["stocks", "Stocks"],
    ["cost", "Cost"],
    ...(BOT ? ([["telegram", "Telegram"]] as [string, string][]) : []),
    ...(TOKEN_CA ? ([["tiers", "$BARYON tiers"]] as [string, string][]) : []),
    ["faq", "Questions"],
    ["contracts", "Contracts"],
  ];
  const h2 = "display text-[clamp(30px,3.4vw,44px)]";
  const sec =
    "scroll-mt-28 border-t border-rule pt-14 first:border-0 first:pt-0";

  return (
    <>
      <Header />
      <PageTransition>
        <main className="page flex flex-1 flex-col bg-void">
          <PageHero
            eyebrow="How it works"
            title="One vault, three agents,"
            muted="four limits."
            lede="Everything here is enforced by the vault contract on Robinhood Chain, or done in the open in your desk log."
          />
          <Paper>
            <div className="mx-auto grid w-full max-w-[1320px] gap-12 px-5 pb-28 pt-16 sm:px-8 sm:pt-20 lg:grid-cols-[220px_minmax(0,1fr)] lg:gap-20">
              <aside className="hidden lg:block">
                <Toc items={toc} />
              </aside>
              <div className="flex min-w-0 max-w-[880px] flex-col gap-14">
                <section id="vault" className={sec} data-reveal>
                  <h2 className={h2}>The vault</h2>
                  <p className="lede mt-4 text-graphite/75">
                    You open a vault with one transaction. It holds USDG and the
                    stock tokens you choose, and it records four limits you set
                    and can change at any time.
                  </p>
                  <dl className="mt-8 grid gap-4 sm:grid-cols-2">
                    {[
                      [
                        "Stocks",
                        "Which stocks the agents may trade. Anything else is closed to them.",
                      ],
                      [
                        "Size per trade",
                        "The most one trade can move, in USDG.",
                      ],
                      [
                        "Daily budget",
                        "The most all agent trades can move in one UTC day.",
                      ],
                      [
                        "Price band",
                        "How far a fill may sit from the pool's 30-minute average, up to 5%.",
                      ],
                    ].map(([k, v]) => (
                      <div key={k} className="sheet lift p-6">
                        <dt className="display text-[22px]">{k}</dt>
                        <dd className="mt-2 text-[15.5px] text-graphite/70">
                          {v}
                        </dd>
                      </div>
                    ))}
                  </dl>
                </section>

                <section id="orders" className={sec} data-reveal>
                  <h2 className={h2}>Writing orders</h2>
                  <p className="lede mt-4 text-graphite/75">
                    Write what you want in plain words. The Trader reads it,
                    repeats it back as a precise order, and you sign it with
                    your wallet so nobody else can add orders to your vault.
                    Some that work:
                  </p>
                  <ul className="film on-dark relative mt-8 overflow-hidden rounded-[var(--radius-panel)] p-3 sm:p-4">
                    <span
                      className="bloom -right-24 -top-28 h-72 w-72 bg-l-g opacity-20"
                      aria-hidden="true"
                    />
                    {ORDERS.map(([o, who, q]) => (
                      <li
                        key={o}
                        className={`${q} relative flex flex-col gap-2 rounded-2xl px-4 py-4 transition-colors hover:bg-white/[0.04] sm:flex-row sm:items-center sm:justify-between sm:gap-6 sm:px-5`}
                      >
                        <span className="data text-[13.5px] text-white/90">
                          &ldquo;{o}&rdquo;
                        </span>
                        <span className="flex shrink-0 items-center gap-2 text-[12.5px] font-semibold text-[var(--ql)]">
                          <i className="dot" />
                          {who}
                        </span>
                      </li>
                    ))}
                  </ul>
                  <p className="mt-5 text-[15px] text-graphite/70">
                    Rules are checked every 15 minutes. Repeating buys run on
                    their schedule. A trade that would break a vault limit
                    waits, and the log says why. A vault runs up to{" "}
                    {TIERS[0].orders} orders at once
                    {TOKEN_CA ? ", more when its owner holds $BARYON" : ""};
                    paused orders don&apos;t count.
                  </p>
                </section>

                <section id="stocks" className={sec} data-reveal>
                  <h2 className={h2}>Stocks a vault can hold</h2>
                  <p className="lede mt-4 text-graphite/75">
                    Robinhood stock tokens with a USDG pool deep enough to give
                    a reliable 30-minute average price.
                  </p>
                  <ul className="mt-7 flex flex-wrap gap-2">
                    {MARKETS.map((m) => (
                      <li
                        key={m.symbol}
                        className="data rounded-full bg-sheet px-3.5 py-2 text-[12.5px] shadow-[inset_0_0_0_1px_var(--color-rule)] transition-transform hover:-translate-y-0.5"
                      >
                        <span className="font-semibold">{m.symbol}</span>{" "}
                        <span className="text-pencil">{m.name}</span>
                      </li>
                    ))}
                  </ul>
                </section>

                <section id="cost" className={sec} data-reveal>
                  <h2 className={h2}>What it costs</h2>
                  <div className="mt-7 grid items-center gap-6 sm:grid-cols-[auto_1fr] sm:gap-10">
                    <p className="display text-[clamp(64px,8vw,104px)] leading-none">
                      {FEE.toFixed(2)}
                      <span className="text-graphite/50">%</span>
                    </p>
                    <p className="text-graphite/75">
                      of each agent trade, paid in USDG to the BARYON treasury:
                      taken from what you spend on a buy, and from what you
                      receive on a sell. Opening a vault, depositing and
                      withdrawing cost only network gas.
                    </p>
                  </div>
                </section>

                {BOT ? (
                  <section id="telegram" className={sec} data-reveal>
                    <h2 className={h2}>Telegram</h2>
                    <p className="mt-4 text-graphite/75">
                      <a
                        className="link"
                        href={`https://t.me/${BOT}`}
                        target="_blank"
                        rel="noreferrer"
                      >
                        @{BOT}
                      </a>{" "}
                      answers in any chat:{" "}
                      <span className="data text-[14px]">/prices</span>,{" "}
                      <span className="data text-[14px]">/price NVDA</span>,{" "}
                      <span className="data text-[14px]">/brief</span>, and{" "}
                      <span className="data text-[14px]">/daily</span> to get
                      the brief each weekday. Anything else you write goes to
                      the desk as a question.
                    </p>
                    <p className="mt-3 text-graphite/75">
                      To follow a vault, send{" "}
                      <span className="data text-[14px]">/link</span>. The bot
                      gives a code that works for 15 minutes; sign it in the app
                      with the wallet that owns the vault. Signing proves
                      ownership and moves nothing. From then on the chat gets
                      every trade, skip and error, and{" "}
                      <span className="data text-[14px]">/log</span> shows the
                      latest. <span className="data text-[14px]">/unlink</span>{" "}
                      stops it.
                    </p>
                  </section>
                ) : null}

                {TOKEN_CA ? (
                  <section id="tiers" className={sec} data-reveal>
                    <h2 className={h2}>$BARYON tiers</h2>
                    <p className="mt-4 text-graphite/75">
                      The desk reads the $BARYON balance of the wallet that owns
                      a vault each time an order is added or resumed. Tiers
                      change how much the desk does; the vault contract, its
                      limits and its fee are the same for everyone.
                    </p>
                    <div className="mt-7 grid gap-4 sm:grid-cols-3">
                      {TIERS.map((t, i) => (
                        <div
                          key={t.name}
                          className={`sheet lift ${["q-b", "q-g", "q-r"][i]} p-6`}
                        >
                          <p className="flex items-center gap-2 font-semibold">
                            <i className="dot" />
                            {t.name}
                          </p>
                          <p className="data mt-3 text-[13px] text-pencil">
                            {t.min
                              ? `${fmtTokens(t.min)}+ $BARYON`
                              : "no token needed"}
                          </p>
                          <p className="mt-4 text-[15px] text-graphite/75">
                            {t.orders} orders running · {t.questions} Telegram
                            questions an hour
                          </p>
                        </div>
                      ))}
                    </div>
                  </section>
                ) : null}

                <section id="faq" className={sec} data-reveal>
                  <h2 className={h2}>Questions</h2>
                  <div className="mt-7 flex flex-col gap-3">
                    {FAQ.map(([q, a]) => (
                      <details key={q} className="faq group sheet px-6">
                        <summary className="flex cursor-pointer list-none items-center justify-between gap-4 py-5 text-[17px] font-semibold">
                          {q}
                          <span className="faq-x" aria-hidden="true" />
                        </summary>
                        <p className="pb-6 text-graphite/70">{a}</p>
                      </details>
                    ))}
                  </div>
                </section>

                <section id="contracts" className={sec} data-reveal>
                  <h2 className={h2}>Contracts</h2>
                  {FACTORY ? (
                    <p className="mt-4">
                      BaryonFactory:{" "}
                      <a
                        className="link data break-all text-[14px]"
                        href={explorer(`address/${FACTORY}`)}
                        target="_blank"
                        rel="noreferrer"
                      >
                        {FACTORY}
                      </a>
                    </p>
                  ) : (
                    <p className="mt-4 text-graphite/70">
                      The factory address appears here once it is live on
                      Robinhood Chain.
                    </p>
                  )}
                  <Link href="/app" className="btn btn-ink has-go mt-8">
                    <Lbl>Open the app</Lbl>
                    <Go />
                  </Link>
                </section>
              </div>
            </div>
            <Footer />
          </Paper>
        </main>
      </PageTransition>
    </>
  );
}
