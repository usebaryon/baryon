import type { Metadata } from "next";
import Link from "next/link";
import { Go, Lbl, Nudge } from "@/components/Btn";
import { Footer, Header } from "@/components/Chrome";
import { CopyText } from "@/components/CopyText";
import { PageHero, Paper } from "@/components/PageHero";
import { PageTransition } from "@/components/PageTransition";
import { Roll } from "@/components/Roll";
import { SocialCards } from "@/components/Social";
import { Medallion } from "@/components/token/Medallion";
import { WalletCheck } from "@/components/token/WalletCheck";
import { explorer } from "@/lib/chain";
import { tokenMarket, type TokenMarket } from "@/lib/market";
import { BUY_URL, SOCIALS } from "@/lib/social";
import { fmtTokens, TIERS, TOKEN_CA } from "@/lib/tiers";

export const metadata: Metadata = {
  title: "$BARYON",
  description: "$BARYON on Robinhood Chain: the contract address, live market numbers, and what holding it in a vault owner's wallet unlocks.",
  alternates: { canonical: "/token" },
};

const usd = (n: number, max = 2) => `$${n.toLocaleString("en-US", { minimumFractionDigits: Math.min(2, max), maximumFractionDigits: max })}`;
const compact = (n: number) => `$${Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 2 }).format(n)}`;
const price = (n: number) => (n >= 1 ? usd(n, 4) : `$${n.toPrecision(4)}`);

export default async function TokenPage() {
  const live = Boolean(TOKEN_CA);
  const market = live ? await tokenMarket().catch(() => null) : null;
  return (
    <>
      <Header />
      <PageTransition>
        <main className="page flex flex-1 flex-col bg-void">
          <PageHero
            eyebrow="The token"
            q="b"
            title="$BARYON"
            muted={live ? "Held, never staked." : "Launching on Pons."}
            lede={
              live
                ? "The desk's token on Robinhood Chain. Holding it in the wallet that owns a vault lets the desk do more for that vault. It never touches the vault itself."
                : "The desk's token on Robinhood Chain. Its contract address appears on this page the moment it is live. This page is the place to check it."
            }
            aside={
              <div className="load-in flex w-full justify-center lg:justify-end" style={{ animationDelay: "320ms" }}>
                <Medallion live={live} />
              </div>
            }
          >
            <div className="flex flex-wrap gap-3">
              {live && BUY_URL ? (
                <a className="btn btn-quark" href={BUY_URL} target="_blank" rel="noreferrer">
                  <Lbl>Get $BARYON on Pons</Lbl>
                  <Go />
                </a>
              ) : null}
              <a className={`btn ${live && BUY_URL ? "btn-ghost" : "btn-quark"}`} href="#tiers">
                <Lbl>What it unlocks</Lbl>
                <Nudge />
              </a>
            </div>
          </PageHero>
          <Paper>
            <div className="mx-auto flex w-full max-w-[1320px] flex-col gap-24 px-5 pb-28 pt-16 sm:px-8 sm:pt-20">
              {live ? <Contract market={market} /> : <Prelaunch />}

              <section aria-labelledby="tiers-h" id="tiers" className="scroll-mt-28">
                <div className="grid gap-6 lg:grid-cols-12 lg:items-end">
                  <h2 id="tiers-h" className="display text-[clamp(32px,4vw,56px)] lg:col-span-7" data-reveal>
                    What holding it changes. <span className="text-graphite/45">Never the vault.</span>
                  </h2>
                  <p className="lede text-graphite/70 lg:col-span-5" data-reveal>
                    The desk reads the $BARYON in the wallet that owns a vault. A tier changes how much the desk does for you, never what the vault contract allows.
                  </p>
                </div>
                <Ladder />
                {live ? (
                  <div className="sheet mt-6 p-6 sm:p-8" data-reveal>
                    <h3 className="text-[18px] font-semibold">Check a wallet</h3>
                    <p className="mt-1 text-[14px] text-graphite/65">Read from chain, the same way the desk reads it when you add or resume an order.</p>
                    <div className="mt-5">
                      <WalletCheck />
                    </div>
                  </div>
                ) : (
                  <p className="mt-6 text-[14px] text-pencil">Until $BARYON is live, every vault is on the Open tier.</p>
                )}
              </section>

              {live ? <HowTo /> : null}

              {SOCIALS.length ? (
                <section aria-labelledby="community">
                  <h2 id="community" className="display text-[clamp(28px,3.4vw,44px)]" data-reveal>
                    Where the desk talks. <span className="text-graphite/45">Follow along.</span>
                  </h2>
                  <div className="mt-8" data-reveal>
                    <SocialCards />
                  </div>
                </section>
              ) : null}

              <section aria-labelledby="token-faq" className="grid gap-8 lg:grid-cols-12">
                <h2 id="token-faq" className="display text-[clamp(28px,3.4vw,44px)] lg:col-span-4" data-reveal>
                  Plain answers.
                </h2>
                <dl className="divide-y divide-rule border-y border-rule lg:col-span-8" data-reveal>
                  {[
                    ["Do I need $BARYON to use a vault?", "No. Every vault starts on the Open tier: 5 running orders and 20 desk questions an hour, with no token at all."],
                    ["Can the token move anything in my vault?", "No. The vault contract does not know $BARYON exists. Tiers live in the desk, which only reads your wallet balance."],
                    ["When is my tier read?", "Each time you add or resume an order. Move tokens out of the wallet and the next order counts the new balance."],
                    ["Which address is the real one?", live ? "Only the address on this page. Check it before you swap." : "None yet. The address will appear here first, at launch."],
                  ].map(([q, a]) => (
                    <div key={q} className="grid gap-2 py-5 sm:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] sm:gap-8">
                      <dt className="text-[16px] font-semibold">{q}</dt>
                      <dd className="text-[15px] text-graphite/75">{a}</dd>
                    </div>
                  ))}
                </dl>
              </section>
            </div>
            <Footer />
          </Paper>
        </main>
      </PageTransition>
    </>
  );
}

/** The address, the ways to verify it, and the market as it stands. */
function Contract({ market }: { market: TokenMarket | null }) {
  const ca = TOKEN_CA as string;
  const stats: [string, string | null, string?][] = [
    ["Price", market?.price != null ? price(market.price) : null, market?.change24h != null ? `${market.change24h >= 0 ? "+" : "−"}${Math.abs(market.change24h).toFixed(2)}% 24h` : undefined],
    ["Market cap", market?.marketCap != null ? compact(market.marketCap) : null],
    ["Liquidity", market?.liquidity != null ? compact(market.liquidity) : null],
    ["Volume 24h", market?.volume24h != null ? compact(market.volume24h) : null],
    ["Supply", market?.supply != null ? fmtTokens(market.supply) : null],
  ];
  const shown = stats.filter(([, v]) => v !== null);
  return (
    <section aria-labelledby="contract" className="flex flex-col gap-4">
      <div className="ca-card film on-dark" data-reveal="scale">
        <span className="bloom -left-24 -top-28 h-72 w-72 bg-l-r opacity-25" aria-hidden="true" />
        <span className="bloom -bottom-32 right-[10%] h-72 w-96 bg-l-b opacity-30" aria-hidden="true" />
        <div className="relative grid gap-6 lg:grid-cols-[minmax(0,1fr)_auto] lg:items-end">
          <div className="min-w-0">
            <h2 id="contract" className="label flex items-center gap-2 !text-mist">
              <i className="size-1.5 rounded-full bg-l-g shadow-[0_0_10px_var(--color-l-g)]" aria-hidden="true" />
              Contract address · Robinhood Chain
            </h2>
            <p className="ca-text data mt-4 text-white">{ca}</p>
            <p className="mt-3 text-[13.5px] text-mist">The only $BARYON contract. Check the address before you swap.</p>
          </div>
          <div className="flex flex-wrap gap-2.5">
            <CopyText text={ca} label="Copy address" className="btn btn-quark" />
            {market?.chart ? (
              <a className="btn btn-ghost" href={market.chart} target="_blank" rel="noreferrer">
                <Lbl>Chart</Lbl>
              </a>
            ) : null}
            <a className="btn btn-ghost" href={explorer(`token/${ca}`)} target="_blank" rel="noreferrer">
              <Lbl>Explorer</Lbl>
            </a>
          </div>
        </div>
      </div>
      {shown.length ? (
        <>
          <dl className={`grid grid-cols-2 gap-3 ${shown.length >= 5 ? "lg:grid-cols-5" : shown.length === 4 ? "lg:grid-cols-4" : "lg:grid-cols-3"}`}>
            {shown.map(([k, v, sub], i) => (
              <div key={k} className={`tile sheet min-w-0 px-4 py-4 sm:px-5 ${i === 0 && shown.length % 2 ? "col-span-2 lg:col-span-1" : ""}`} data-reveal>
                <dt className="label">{k}</dt>
                <dd className="display mt-1.5 text-[22px] leading-none sm:text-[26px]">
                  <Roll text={v as string} />
                </dd>
                {sub ? <dd className={`data mt-2 text-[12px] ${sub.startsWith("+") ? "text-ink-g" : "text-ink-r"}`}>{sub}</dd> : null}
              </div>
            ))}
          </dl>
          <p className="text-[12.5px] text-pencil">
            Supply from the token contract. Price, market cap, liquidity and volume from DexScreener{market?.dex ? ` (${market.dex} pool)` : ""}, refreshed every few minutes.
          </p>
        </>
      ) : null}
    </section>
  );
}

/** Before launch: what will appear here, and nothing that pretends to be a number. */
function Prelaunch() {
  return (
    <section aria-labelledby="prelaunch" className="ca-card film on-dark" data-reveal="scale">
      <span className="bloom -left-24 -top-28 h-72 w-72 bg-l-g opacity-20" aria-hidden="true" />
      <span className="bloom -bottom-32 right-[10%] h-72 w-96 bg-l-b opacity-25" aria-hidden="true" />
      <div className="relative grid gap-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] lg:items-center">
        <div>
          <h2 id="prelaunch" className="label flex items-center gap-2 !text-mist">
            <i className="prelaunch-dot" aria-hidden="true" />
            Contract address · Robinhood Chain
          </h2>
          <p className="ca-text data mt-4 flex items-center gap-3 text-white/40">
            <span>0x</span>
            <span className="ca-wait" aria-hidden="true" />
            <span className="sr-only">Not live yet</span>
          </p>
          <p className="mt-3 max-w-md text-[14px] text-mist">Not live yet. At launch the address appears here, with the price, the pool and a link to Pons.</p>
        </div>
        <ul className="grid gap-2.5 text-[14px] text-white/80">
          {["Launches on Pons, paired with ETH", "Holder tiers switch on for every vault the same day", "Nothing to do for vaults already running"].map((t) => (
            <li key={t} className="flex items-center gap-3 rounded-2xl bg-white/[0.04] px-4 py-3 shadow-[inset_0_0_0_1px_rgb(255_255_255/0.06)]">
              <i className="size-1.5 shrink-0 rounded-full bg-white/50" aria-hidden="true" />
              {t}
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

/** The three tiers on one scale: how much you hold sets how far along it you stand. */
function Ladder() {
  const Q = ["q-b", "q-g", "q-r"];
  return (
    <div className="mt-10">
      <div className="ladder relative mb-5 hidden lg:block" aria-hidden="true">
        <span className="ladder-track" />
        {TIERS.map((t, i) => (
          <span key={t.name} className={`ladder-stop ${Q[i]}`} style={{ left: `${(i / (TIERS.length - 1)) * 100}%` }}>
            <i />
            <b className="data">{t.min ? `${fmtTokens(t.min)}` : "0"}</b>
          </span>
        ))}
      </div>
      <ol className="grid gap-4 lg:grid-cols-3">
        {TIERS.map((t, i) => (
          <li key={t.name} className={`tier-card spot sheet ${Q[i]}`} data-reveal="scale">
            <span className="tier-glow" aria-hidden="true" />
            <div className="relative">
              <p className="flex items-center justify-between gap-3">
                <span className="flex items-center gap-2.5 text-[17px] font-semibold">
                  <i className="dot" />
                  {t.name}
                </span>
                <span className="data rounded-full bg-table px-2.5 py-1 text-[11.5px] text-pencil">{t.min ? `${fmtTokens(t.min)}+ $BARYON` : "no token needed"}</span>
              </p>
              <dl className="mt-8 grid grid-cols-2 gap-4 border-t border-rule pt-6">
                <div>
                  <dt className="label">Orders per vault</dt>
                  <dd className="display mt-1 text-[44px] leading-none tabular-nums">{t.orders}</dd>
                </div>
                <div>
                  <dt className="label">Desk questions / hour</dt>
                  <dd className="display mt-1 text-[44px] leading-none tabular-nums">{t.questions}</dd>
                </div>
              </dl>
            </div>
          </li>
        ))}
      </ol>
    </div>
  );
}

/** Getting it, in the order it happens. */
function HowTo() {
  const steps: [string, string, React.ReactNode][] = [
    ["Add Robinhood Chain", "Chain ID 4663. Your wallet needs a little ETH there for gas.", null],
    [
      "Swap on Pons",
      "ETH for $BARYON, against the address above.",
      BUY_URL ? (
        <a key="buy" className="link text-[14px] font-semibold" href={BUY_URL} target="_blank" rel="noreferrer">
          Open Pons
        </a>
      ) : null,
    ],
    [
      "Hold it where your vault is owned",
      "The desk reads the wallet that owns the vault. No staking, no lock.",
      <Link key="app" className="link text-[14px] font-semibold" href="/app">
        Your vault
      </Link>,
    ],
  ];
  return (
    <section aria-labelledby="howto">
      <h2 id="howto" className="display text-[clamp(28px,3.4vw,44px)]" data-reveal>
        Getting it. <span className="text-graphite/45">Three steps.</span>
      </h2>
      <ol className="mt-8 grid gap-4 md:grid-cols-3">
        {steps.map(([title, body, action], i) => (
          <li key={title} className="sheet relative overflow-hidden p-6 sm:p-7" data-reveal>
            <span className="data text-[12px] text-pencil">Step {i + 1}</span>
            <h3 className="mt-3 text-[19px] font-semibold">{title}</h3>
            <p className="mt-2 text-[14.5px] text-graphite/75">{body}</p>
            {action ? <div className="mt-4">{action}</div> : null}
          </li>
        ))}
      </ol>
    </section>
  );
}
