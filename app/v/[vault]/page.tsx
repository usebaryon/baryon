import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Go, Lbl } from "@/components/Btn";
import { Footer, Header } from "@/components/Chrome";
import { PageHero, Paper } from "@/components/PageHero";
import { PageTransition } from "@/components/PageTransition";
import { LiveHoldings, LiveTotal } from "@/components/LiveVault";
import { vaultCard, type VaultCard } from "@/lib/agents/share";
import { explorer } from "@/lib/chain";

const money = (n: number) => `$${n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const shortAddr = (a: string) => `${a.slice(0, 6)}…${a.slice(-4)}`.toLowerCase();
const when = (iso: string) => new Date(iso).toLocaleString("en-US", { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "UTC" }) + " UTC";
const AGENT: Record<string, { name: string; q: string }> = { trader: { name: "Trader", q: "q-g" }, saver: { name: "Saver", q: "q-b" }, researcher: { name: "Researcher", q: "q-r" } };

// Each page waits for its vault's reads, so an address that is not a vault gets a real 404.
export const instant = false;

export async function generateMetadata({ params }: { params: Promise<{ vault: string }> }): Promise<Metadata> {
  const { vault } = await params;
  const card = await vaultCard(vault).catch(() => null);
  if (!card) return { title: "Vault not found", robots: { index: false } };
  return {
    title: `Vault ${shortAddr(card.address)}`,
    description: `A BARYON vault on Robinhood Chain worth ${money(card.usd)}. Three agents trade it inside limits its owner set on-chain; only the owner can withdraw.`,
    alternates: { canonical: `/v/${card.address}` },
    // someone's own vault: shared by link, not listed in search
    robots: { index: false },
  };
}

export default async function VaultSharePage({ params }: { params: Promise<{ vault: string }> }) {
  return (
    <>
      <Header />
      <PageTransition>
        <main className="page flex flex-1 flex-col bg-void">
          <Body params={params} />
        </main>
      </PageTransition>
      <Footer />
    </>
  );
}

async function Body({ params }: { params: Promise<{ vault: string }> }) {
  const { vault } = await params;
  const card = await vaultCard(vault).catch(() => null);
  if (!card) notFound();
  return (
    <>
      <PageHero
        eyebrow="A BARYON vault"
        title={<LiveTotal holdings={card.holdings} />}
        compact
        lede={`Vault ${shortAddr(card.address)} on Robinhood Chain. Three agents trade it inside limits its owner set on-chain. Only the owner can withdraw.`}
        aside={<Stats card={card} />}
      >
        <div className="flex flex-wrap gap-3">
          <Link href="/app" className="btn btn-quark">
            <Lbl>Open your own vault</Lbl>
            <Go />
          </Link>
          <a className="btn btn-ghost" href={explorer(`address/${card.address}`)} target="_blank" rel="noreferrer">
            <Lbl>View on the explorer</Lbl>
          </a>
        </div>
      </PageHero>
      <Paper>
        <div className="mx-auto grid w-full max-w-[1320px] gap-6 px-5 py-14 sm:px-8 lg:grid-cols-2">
          <section className="sheet overflow-hidden" aria-labelledby="held">
            <LiveHoldings holdings={card.holdings} />
          </section>
          <section className="sheet p-6 sm:p-8" aria-labelledby="latest">
            <h2 id="latest" className="display text-[24px]">
              Latest trades
            </h2>
            <p className="mt-1 text-[14px] text-graphite/65">Each one with the reason the agent wrote.</p>
            {card.recent.length ? (
              <ol className="mt-5 flex flex-col gap-4">
                {card.recent.map((t, i) => {
                  const a = AGENT[t.agent] ?? AGENT.trader;
                  return (
                    <li key={i} className={`${a.q} relative border-l-2 border-[var(--q)] pl-4`}>
                      <p className="data text-[12px] text-pencil">
                        <span className="font-semibold uppercase text-graphite/80">{a.name}</span> · {when(t.at)}
                        {t.tx ? (
                          <>
                            {" · "}
                            <a className="link" href={explorer(`tx/${t.tx}`)} target="_blank" rel="noreferrer">
                              tx
                            </a>
                          </>
                        ) : null}
                      </p>
                      <p className="mt-1 text-[14.5px]">{t.text}</p>
                    </li>
                  );
                })}
              </ol>
            ) : (
              <p className="mt-5 text-[14.5px] text-graphite/75">No trades yet. The agents trade once the owner writes an order and its condition is met.</p>
            )}
          </section>
        </div>
      </Paper>
    </>
  );
}

function Stats({ card }: { card: VaultCard }) {
  const rows: [string, string][] = [
    ["Trades by the agents", String(card.trades)],
    ["By the Trader", String(card.byAgent.trader)],
    ["By the Saver", String(card.byAgent.saver)],
    ["First trade", card.since ? when(card.since) : "Not yet"],
  ];
  return (
    <div className="film load-in relative w-full overflow-hidden p-6 sm:p-7" style={{ animationDelay: "420ms" }}>
      <span className="bloom -right-20 -top-24 h-64 w-64 bg-l-b opacity-30" aria-hidden="true" />
      <dl className="relative flex flex-col gap-4">
        {rows.map(([k, v]) => (
          <div key={k} className="flex items-baseline justify-between gap-4 border-b border-white/10 pb-3 last:border-0 last:pb-0">
            <dt className="label">{k}</dt>
            <dd className="data text-[15px] text-white">{v}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}
