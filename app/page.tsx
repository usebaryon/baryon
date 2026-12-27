import { cacheLife } from "next/cache";
import Link from "next/link";
import { Go, Lbl, Nudge } from "@/components/Btn";
import { CopyText } from "@/components/CopyText";
import { EventFrame } from "@/components/EventFrame";
import { Footer, Header } from "@/components/Chrome";
import { PageTransition } from "@/components/PageTransition";
import { HeroStory, type AgentCard } from "@/components/HeroStory";
import { Marquee } from "@/components/Tape";
import { fmtTokens, TIERS } from "@/lib/tiers";
import { latestBrief } from "@/lib/store";

async function cachedBrief() {
  "use cache";
  cacheLife("minutes");
  return latestBrief().catch(() => null);
}

const FEE = (Number(process.env.NEXT_PUBLIC_FEE_BPS ?? 20) / 100).toFixed(2);
const TOKEN_CA = process.env.NEXT_PUBLIC_TOKEN_CA;
const BOT = process.env.NEXT_PUBLIC_TELEGRAM_BOT?.replace(/^@/, "");

const AGENTS: AgentCard[] = [
  {
    q: "q-r",
    name: "Researcher",
    when: "Every weekday, before the US open",
    what: "Reads the night's news on the stocks your vault can hold and gives each one a stance: accumulate, hold, trim or watch. The brief is public; the other two agents read it.",
    sample:
      "NVDA · accumulate · then the reason in one or two sentences, with the sources it read.",
  },
  {
    q: "q-g",
    name: "Trader",
    when: "Every 15 minutes",
    what: "Runs the rules you write in your own words. It checks each rule against the pool price and the brief, and trades only when the condition is met.",
    sample:
      "“Buy $50 of NVDA when it is 4% under its day average. At most once a day.”",
  },
  {
    q: "q-b",
    name: "Saver",
    when: "On your schedule",
    what: "Buys a fixed amount on a fixed rhythm, whatever the news says. The slow, boring part of a portfolio, done without you remembering.",
    sample: "“$25 of SPY every Monday.”",
  },
];

const CAN = [
  ["Swap between USDG and the stocks you allowed", "trade()"],
  ["Up to your size per trade", "limits.maxTrade"],
  ["Up to your budget per day (UTC)", "limits.dailyCap"],
  ["Only near the pool's 30-minute average price", "limits.maxSlippageBps"],
];
const CANNOT = [
  ["Withdraw anything. Only you can, at any time", "withdraw() · owner only"],
  ["Send tokens to any other address", "recipient is the vault"],
  ["Touch a stock you did not allow", "setMarket() · owner only"],
  [
    "Change your limits, or keep trading after you switch them off",
    "setExecutor(0)",
  ],
];

const STEPS = [
  [
    "Open a vault",
    "Pick the stocks the agents may trade, a size per trade, a daily budget and a price band. One transaction; the vault is yours.",
  ],
  [
    "Fund it with USDG",
    "Send USDG from your wallet. Stocks you already hold can go in too.",
  ],
  [
    "Write your orders",
    "In plain words. The Trader repeats each one back as it will run it, and you sign it with your wallet.",
  ],
  [
    "Watch the desk",
    "Every trade lands in your log with its reason and transaction. Switch the agents off or withdraw whenever you like.",
  ],
];

/** Heights (px, inside the 120px band) where the track meets each step's marker, left to right. */
const STEP_Y = [70, 26, 84, 40];

/** Catmull-Rom through the points, as cubic Bézier segments: a smooth curve that passes through every marker. */
function smooth(pts: [number, number][]) {
  let d = `M ${pts[0][0]} ${pts[0][1]}`;
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[i - 1] ?? pts[i];
    const p1 = pts[i];
    const p2 = pts[i + 1];
    const p3 = pts[i + 2] ?? p2;
    const c1 = [p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6];
    const c2 = [p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6];
    d += ` C ${c1[0].toFixed(1)} ${c1[1].toFixed(1)}, ${c2[0].toFixed(1)} ${c2[1].toFixed(1)}, ${p2[0]} ${p2[1]}`;
  }
  return d;
}

/**
 * A bubble-chamber track through the four steps: dotted, curving, drawn as you scroll.
 * x is in 0..1000 across the row (columns start at 0, 25.5%, 51%, 76.5% with a 24px gap); y is in px.
 */
function StepTrack() {
  const xs = [16, 271, 526, 781].map((x) => x * 1.0);
  const d = smooth([
    [0, STEP_Y[0] + 8],
    ...xs.map((x, i) => [x, STEP_Y[i]] as [number, number]),
    [1000, 30],
  ]);
  return (
    <svg
      viewBox="0 0 1000 120"
      preserveAspectRatio="none"
      className="absolute inset-x-0 top-0 h-[120px] w-full"
      aria-hidden="true"
      data-wipe
    >
      <defs>
        <linearGradient id="trk" x1="0" x2="1">
          <stop offset="0" stopColor="#d6345a" />
          <stop offset="0.5" stopColor="#1e9e6a" />
          <stop offset="1" stopColor="#2f5bd8" />
        </linearGradient>
        {xs.map((x, i) => (
          <clipPath key={x} id={`upto-${i}`}>
            <rect x="0" y="0" width={x} height="120" />
          </clipPath>
        ))}
      </defs>
      <path
        d={d}
        fill="none"
        stroke="url(#trk)"
        strokeWidth="5"
        strokeLinecap="round"
        strokeDasharray="0.1 11"
        vectorEffect="non-scaling-stroke"
      />
      {/* the way so far, lit when you point at a step */}
      {xs.map((x, i) => (
        <path
          key={x}
          className={`step-lit step-lit-${i + 1}`}
          d={d}
          fill="none"
          stroke="url(#trk)"
          strokeWidth="3"
          strokeLinecap="round"
          clipPath={`url(#upto-${i})`}
          vectorEffect="non-scaling-stroke"
        />
      ))}
    </svg>
  );
}

const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL || "https://usebaryon.com";
/** What search engines read about the site: the product and how to reach it. Facts only. */
const LD = {
  "@context": "https://schema.org",
  "@graph": [
    { "@type": "WebSite", name: "BARYON", url: SITE_URL },
    {
      "@type": "SoftwareApplication",
      name: "BARYON",
      url: `${SITE_URL}/app`,
      applicationCategory: "FinanceApplication",
      operatingSystem: "Web",
      description: "Three agents work a vault of tokenized US stocks on Robinhood Chain, inside limits the owner sets on-chain. Only the owner can withdraw.",
    },
  ],
};

export default async function Home() {
  const brief = await cachedBrief();

  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(LD) }} />
      <Header />
      <PageTransition>
        <main className="landing bg-void">
          <HeroStory agents={AGENTS} />
          <Marquee />

          {/* paper rises over the chamber */}
          <div className="relative z-10 rounded-t-[40px] bg-table">
            <div className="mx-auto w-full max-w-[1320px] px-5 sm:px-8">
              {/* ------------------------------------------------------------ permissions */}
              <section
                className="grid gap-12 py-24 md:py-32 lg:grid-cols-12 lg:gap-10"
                aria-labelledby="perm"
              >
                <div className="lg:col-span-5">
                  <div className="lg:sticky lg:top-24">
                    <p className="eyebrow" data-reveal>
                      The contract
                    </p>
                    <h2
                      id="perm"
                      className="display mt-4 text-[clamp(38px,4.6vw,64px)]"
                      data-reveal
                    >
                      Written in the contract.{" "}
                      <span className="text-graphite/50">
                        Not in a promise.
                      </span>
                    </h2>
                    <p
                      className="lede mt-6 max-w-md text-graphite/70"
                      data-reveal
                    >
                      The vault checks every trade the agents send against
                      limits only you can change. Each trade pays a {FEE}% desk
                      fee in USDG, and that fee is the only thing that leaves
                      your vault without you.
                    </p>
                    <Link
                      href="/docs#vault"
                      className="btn btn-line mt-8"
                      data-reveal
                    >
                      <Lbl>Read the vault rules</Lbl>
                      <Nudge />
                    </Link>
                  </div>
                </div>

                <div className="flex flex-col gap-5 lg:col-span-7">
                  <div className="sheet p-3 sm:p-4" data-reveal="scale">
                    <h3 className="flex items-center gap-2.5 px-3 pb-3 pt-2 text-[17px] font-semibold sm:px-4">
                      <span className="grid h-7 w-7 place-items-center rounded-full bg-q-g/12 text-[15px] text-ink-g">
                        +
                      </span>
                      The agents can
                    </h3>
                    <ul className="flex flex-col gap-1.5">
                      {CAN.map(([text, ref]) => (
                        <li
                          key={text}
                          className="rule-row flex flex-col gap-1 rounded-2xl bg-table/70 px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between sm:gap-6"
                        >
                          <span className="flex items-center gap-3">
                            <svg
                              className="rule-tick shrink-0 text-q-g"
                              viewBox="0 0 16 16"
                              width="16"
                              height="16"
                              fill="none"
                              stroke="currentColor"
                              strokeWidth="2"
                              strokeLinecap="round"
                              strokeLinejoin="round"
                              aria-hidden="true"
                            >
                              <path d="m3 8.4 3.2 3.1L13 4.6" pathLength="1" />
                            </svg>
                            {text}
                          </span>
                          <span className="data shrink-0 text-[12px] text-pencil">
                            {ref}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </div>
                  <div
                    className="film on-dark relative overflow-hidden p-3 sm:p-4"
                    data-reveal="scale"
                  >
                    <span
                      className="bloom -right-24 -top-24 h-64 w-64 bg-l-r opacity-30"
                      aria-hidden="true"
                    />
                    <h3 className="relative flex items-center gap-2.5 px-3 pb-3 pt-2 text-[17px] font-semibold text-white sm:px-4">
                      <span className="grid h-7 w-7 place-items-center rounded-full bg-l-r/15 text-[15px] text-l-r">
                        ×
                      </span>
                      The agents cannot
                    </h3>
                    <ul className="relative flex flex-col gap-1.5">
                      {CANNOT.map(([text, ref]) => (
                        <li
                          key={text}
                          className="rule-row rule-locked relative flex flex-col gap-1 overflow-hidden rounded-2xl bg-white/[0.04] px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between sm:gap-6"
                        >
                          <span className="flex items-center gap-3 text-white/90">
                            <svg
                              className="rule-lock shrink-0 text-l-r"
                              viewBox="0 0 16 16"
                              width="16"
                              height="16"
                              fill="none"
                              stroke="currentColor"
                              strokeWidth="1.8"
                              strokeLinecap="round"
                              aria-hidden="true"
                            >
                              <path
                                className="shackle"
                                d="M5 7V5a3 3 0 0 1 6 0v2"
                              />
                              <rect
                                x="3"
                                y="7"
                                width="10"
                                height="7"
                                rx="2"
                                fill="currentColor"
                                fillOpacity="0.18"
                              />
                            </svg>
                            {text}
                          </span>
                          <span className="data shrink-0 text-[12px] text-mist/80">
                            {ref}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </div>
                </div>
              </section>

              {/* ------------------------------------------------------------ brief (only once one exists) */}
              {brief ? (
                <section className="pb-24 md:pb-32" aria-labelledby="brief">
                  <div
                    className="film on-dark relative overflow-hidden rounded-[var(--radius-panel)] px-6 py-12 sm:px-12 sm:py-16 lg:px-16"
                    data-reveal="scale"
                  >
                    <span
                      className="bloom -left-32 -top-40 h-96 w-96 bg-l-r opacity-25"
                      aria-hidden="true"
                    />
                    <span
                      className="bloom -bottom-48 right-0 h-96 w-[28rem] bg-l-b opacity-20"
                      aria-hidden="true"
                    />
                    <div className="relative">
                      <p className="flex items-center gap-2.5 text-[14px] font-semibold text-l-r">
                        <i className="dot q-r" />
                        The Researcher · {`brief for ${brief.id}`}
                      </p>
                      <>
                        <h2
                          id="brief"
                          className="display mt-5 max-w-4xl text-[clamp(32px,4vw,56px)] text-white"
                        >
                          {brief.headline}
                        </h2>
                        <p className="lede mt-6 max-w-3xl text-mist">
                          {brief.summary}
                        </p>
                        <ul className="mt-9 flex flex-wrap gap-2">
                          {brief.notes.slice(0, 8).map((n) => (
                            <li
                              key={n.symbol}
                              className="flex items-center gap-2.5 rounded-full border border-white/10 bg-white/[0.04] px-4 py-2 text-[14px]"
                            >
                              <span className="font-semibold text-white">
                                {n.symbol}
                              </span>
                              <span className="text-mist">{n.stance}</span>
                            </li>
                          ))}
                        </ul>
                        <Link href="/brief" className="btn btn-quark mt-10">
                          <Lbl>Read the full brief</Lbl>
                          <Go />
                        </Link>
                      </>
                    </div>
                  </div>
                </section>
              ) : null}

              {/* ------------------------------------------------------------ telegram */}
              {BOT ? (
                <section className="pb-24 md:pb-32" aria-labelledby="tg">
                  <div className="grid gap-12 lg:grid-cols-12 lg:items-center lg:gap-10">
                    <div className="lg:col-span-5">
                      <p className="eyebrow" data-reveal>
                        Telegram
                      </p>
                      <h2
                        id="tg"
                        className="display mt-4 text-[clamp(38px,4.6vw,64px)]"
                        data-reveal
                      >
                        The desk,{" "}
                        <span className="text-graphite/50">
                          in your pocket.
                        </span>
                      </h2>
                      <p
                        className="lede mt-6 max-w-md text-graphite/70"
                        data-reveal
                      >
                        Link a chat to your vault by signing one code with the
                        owner wallet. Every trade, skip and error then arrives
                        as it happens, with its reason and transaction.
                      </p>
                      <ul
                        className="mt-7 flex max-w-md flex-wrap gap-2"
                        data-reveal
                      >
                        {[
                          ["/prices", "all 14 stocks"],
                          ["/brief", "today's stances"],
                          ["/link", "follow your vault"],
                          ["/log", "latest desk log"],
                          ["/daily", "brief each weekday"],
                          ["any text", "ask the desk"],
                        ].map(([c, d]) => (
                          <li
                            key={c}
                            className="rounded-full bg-white px-3.5 py-1.5 text-[14px] shadow-[inset_0_0_0_1px_rgb(20_24_30/0.07)]"
                          >
                            <span className="font-semibold">{c}</span>{" "}
                            <span className="text-pencil">{d}</span>
                          </li>
                        ))}
                      </ul>
                      <a
                        href={`https://t.me/${BOT}`}
                        target="_blank"
                        rel="noreferrer"
                        className="btn btn-ink has-go mt-9"
                        data-reveal
                      >
                        <Lbl>Open @{BOT}</Lbl>
                        <Go />
                      </a>
                    </div>
                    <figure
                      className="film on-dark relative overflow-hidden rounded-[var(--radius-panel)] p-5 sm:p-8 lg:col-span-7"
                      data-reveal="scale"
                    >
                      <span
                        className="bloom -right-20 top-10 h-72 w-72 bg-l-g opacity-20"
                        aria-hidden="true"
                      />
                      <figcaption className="relative text-[13px] font-medium text-mist">
                        What a linked chat receives
                      </figcaption>
                      <div className="relative mt-6 flex flex-col gap-3">
                        <div className="ml-auto rounded-2xl rounded-br-md bg-l-b px-4 py-2 text-[14.5px] text-white">
                          /link
                        </div>
                        <div className="max-w-[90%] rounded-2xl rounded-bl-md bg-white/[0.06] px-4 py-3 text-[14.5px] leading-relaxed text-white/85">
                          Open the app with the wallet that owns the vault and
                          sign code{" "}
                          <span className="data text-white">K7QM2XPA</span>. It
                          works for 15 minutes.
                        </div>
                        <div className="max-w-[90%] rounded-2xl rounded-bl-md bg-white/[0.06] px-4 py-3 text-[14.5px] leading-relaxed text-white/85">
                          <span className="data text-[12px] text-mist">
                            0x3f1a…c09e
                          </span>
                          <br />
                          <span className="font-semibold text-l-g">
                            Trader
                          </span>{" "}
                          · trade
                          <br />
                          Bought $50.00 of NVDA: NVDA 4.1% under its 24h average
                          (rule: 4% under its 24h average).
                          <br />
                          <span className="text-[#8fa9ff] underline underline-offset-2">
                            Transaction
                          </span>
                        </div>
                        <div className="max-w-[90%] rounded-2xl rounded-bl-md bg-white/[0.06] px-4 py-3 text-[14.5px] leading-relaxed text-white/85">
                          <span className="font-semibold text-[#8fa9ff]">
                            Saver
                          </span>{" "}
                          · skip
                          <br />
                          Today&apos;s budget is used up, so buying SPY waits
                          for tomorrow.
                        </div>
                      </div>
                    </figure>
                  </div>
                </section>
              ) : null}

              {/* ------------------------------------------------------------ start */}
              <section className="pb-24 md:pb-32" aria-labelledby="start">
                <div className="flex flex-col justify-between gap-6 md:flex-row md:items-end">
                  <h2
                    id="start"
                    className="display text-[clamp(38px,4.6vw,64px)]"
                    data-reveal
                  >
                    Four steps,{" "}
                    <span className="text-graphite/50">then they work.</span>
                  </h2>
                </div>
                <div className="steps relative mt-12 md:mt-14">
                  <div className="hidden lg:block">
                    <StepTrack />
                  </div>
                  <ol className="relative grid max-w-2xl gap-4 lg:max-w-none lg:grid-cols-4 lg:gap-6">
                    {STEPS.map(([title, text], i) => (
                      <li
                        key={title}
                        className="relative pl-12 lg:pl-0 lg:pt-[136px]"
                        data-reveal
                      >
                        <span
                          className="step-mark absolute left-0 top-0 z-10 grid h-8 w-8 place-items-center rounded-full bg-graphite text-[13px] font-semibold text-white ring-[6px] ring-table lg:top-[var(--y)]"
                          style={{ ["--y" as string]: `${STEP_Y[i] - 16}px` }}
                          aria-hidden="true"
                        >
                          {i + 1}
                        </span>
                        {i < STEPS.length - 1 ? (
                          <span
                            className="absolute bottom-[-1rem] left-[15px] top-10 w-px bg-rule lg:hidden"
                            aria-hidden="true"
                          />
                        ) : null}
                        <h3 className="text-[20px] font-semibold tracking-[-0.01em]">
                          {title}
                        </h3>
                        <p className="mt-2 text-[15.5px] text-graphite/70">
                          {text}
                        </p>
                      </li>
                    ))}
                  </ol>
                </div>
              </section>

              {/* ------------------------------------------------------------ token */}
              <section className="pb-24 md:pb-32" aria-labelledby="token">
                <div className="film on-dark relative grid overflow-hidden rounded-[var(--radius-panel)] lg:grid-cols-12" data-reveal="scale">
                  <span className="bloom -left-24 -top-32 h-80 w-80 bg-l-b opacity-25" aria-hidden="true" />
                  <span className="bloom -bottom-40 right-[20%] h-80 w-96 bg-l-r opacity-20" aria-hidden="true" />
                  <div className="relative z-10 px-6 py-12 sm:px-12 sm:py-16 lg:col-span-7 lg:px-16 lg:py-20">
                    <p className="eyebrow !text-mist">The token</p>
                    <h2 id="token" className="display mt-4 text-[clamp(38px,4.6vw,64px)] text-white">
                      $BARYON <span className="text-white/45">{TOKEN_CA ? "Held, never staked." : "Launching on Pons."}</span>
                    </h2>
                    <p className="lede mt-6 max-w-md text-mist">
                      {TOKEN_CA
                        ? "Holding it in the wallet that owns a vault lets the desk do more for that vault. It never touches the vault itself."
                        : "Holding it will let the desk do more for your vault, never touch it. The address appears on the token page first, at launch."}
                    </p>
                    {TOKEN_CA ? (
                      <div className="mt-7 flex flex-wrap items-center gap-2">
                        <span className="data break-all rounded-xl bg-white/[0.06] px-3.5 py-2.5 text-[12.5px] text-white/85 shadow-[inset_0_0_0_1px_rgb(255_255_255/0.08)]">{TOKEN_CA}</span>
                        <CopyText text={TOKEN_CA} label="Copy" className="btn btn-ghost !h-10 !px-4 !text-[13.5px]" />
                      </div>
                    ) : null}
                    <div className="mt-9">
                      <Link href="/token" className="btn btn-quark">
                        <Lbl>{TOKEN_CA ? "See $BARYON" : "The token page"}</Lbl>
                        <Go />
                      </Link>
                    </div>
                  </div>
                  <ul className="relative z-10 grid content-center gap-2.5 px-6 pb-12 sm:px-12 sm:pb-16 lg:col-span-5 lg:py-20 lg:pl-0 lg:pr-16" aria-label="Holder tiers">
                    {TIERS.map((t, i) => (
                      <li key={t.name} className={`${["q-b", "q-g", "q-r"][i]} flex items-center gap-4 rounded-2xl bg-white/[0.05] px-5 py-4 shadow-[inset_0_0_0_1px_rgb(255_255_255/0.08)]`}>
                        <i className="dot" />
                        <span className="min-w-0 flex-1">
                          <b className="block text-[16px] font-semibold text-white">{t.name}</b>
                          <span className="data mt-0.5 block text-[12.5px] text-mist">{t.min ? `${fmtTokens(t.min)}+ $BARYON` : "no token needed"}</span>
                        </span>
                        <span className="text-[14px] text-white/75">{t.orders} orders</span>
                      </li>
                    ))}
                  </ul>
                </div>
              </section>

              {/* ------------------------------------------------------------ close */}
              <section className="pb-24 md:pb-28" aria-labelledby="close">
                <div
                  className="film on-dark relative grid overflow-hidden rounded-[var(--radius-panel)] lg:grid-cols-2"
                  data-reveal="scale"
                >
                  <div className="relative z-10 px-6 py-12 sm:px-12 sm:py-16 lg:px-16 lg:py-20">
                    <h2
                      id="close"
                      className="display text-[clamp(38px,4.6vw,64px)] text-white"
                    >
                      Three agents.{" "}
                      <span className="text-white/45">One vault. Yours.</span>
                    </h2>
                    <p className="lede mt-6 max-w-md text-mist">
                      The desk starts on the next run after your first order. The practice vault needs no wallet.
                    </p>
                    <div className="mt-9 flex flex-wrap gap-3">
                      <Link href="/app" className="btn btn-quark">
                        <Lbl>Open a vault</Lbl>
                        <Go />
                      </Link>
                      <Link href="/demo" className="btn btn-ghost">
                        <Lbl>Try the practice vault</Lbl>
                        <Nudge />
                      </Link>
                    </div>
                  </div>
                  <EventFrame className="!rounded-none !shadow-none min-h-[320px] lg:min-h-full" />
                </div>
              </section>
            </div>
            <Footer />
          </div>
        </main>
      </PageTransition>
    </>
  );
}
