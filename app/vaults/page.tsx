import type { Metadata } from "next";
import { cacheLife, cacheTag } from "next/cache";
import Link from "next/link";
import { connection } from "next/server";
import { Go, Lbl } from "@/components/Btn";
import { Footer, Header } from "@/components/Chrome";
import { PageHero, Paper } from "@/components/PageHero";
import { PageTransition } from "@/components/PageTransition";
import { vaultCard, type VaultCard } from "@/lib/agents/share";
import { listListings } from "@/lib/store";

export const instant = false;

export const metadata: Metadata = {
  title: "Vault board",
  description: "BARYON vaults whose owners chose to show them: what the agents' trades come to at today's pool prices, read from chain and the desk log.",
  alternates: { canonical: "/vaults" },
};

const money = (n: number) => `$${n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const signed = (n: number) => `${n >= 0 ? "+" : "−"}${money(Math.abs(n))}`;
const shortAddr = (a: string) => `${a.slice(0, 6)}…${a.slice(-4)}`.toLowerCase();
const day = (iso: string) => new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });

/** Listed vaults, ranked by the agents' result in percent of what they spent. Vaults with no agent buys rank last. */
async function board(): Promise<VaultCard[]> {
  "use cache";
  cacheLife("minutes");
  cacheTag("board");
  const listed = await listListings().catch(() => []);
  const cards = (await Promise.all(listed.slice(0, 100).map((l) => vaultCard(l.vault).catch((e) => (console.error("board:", e), null))))).filter((c): c is VaultCard => !!c);
  return cards.sort((a, b) => (b.result.pct ?? -Infinity) - (a.result.pct ?? -Infinity) || b.usd - a.usd);
}

export default async function VaultsPage() {
  // rendered per request, so a vault shows (or leaves) as soon as its owner signs; the rows stay cached under the "board" tag
  await connection();
  const rows = await board();
  return (
    <>
      <Header />
      <PageTransition>
        <main className="page flex flex-1 flex-col bg-void">
          <PageHero
            eyebrow="The board"
            q="g"
            title="Vaults in the open."
            muted="By their owners' choice."
            lede="Owners can show their vault here from the desk, signed with their wallet, and take it off the same way. Each row is read from chain and the desk's own log."
          />
          <Paper>
            <div className="mx-auto w-full max-w-[1320px] px-5 pb-28 pt-16 sm:px-8 sm:pt-20">
              {rows.length ? (
                <div className="sheet overflow-hidden" data-reveal>
                  <div className="overflow-x-auto">
                    <table className="w-full min-w-[720px] text-left">
                      <thead>
                        <tr className="label">
                          <th className="px-6 py-4 font-normal sm:px-8">#</th>
                          <th className="px-3 py-4 font-normal">Vault</th>
                          <th className="px-3 py-4 text-right font-normal">Agents&apos; result</th>
                          <th className="px-3 py-4 text-right font-normal">Value</th>
                          <th className="px-3 py-4 text-right font-normal">Trades</th>
                          <th className="px-6 py-4 text-right font-normal sm:px-8">First trade</th>
                        </tr>
                      </thead>
                      <tbody>
                        {rows.map((c, i) => (
                          <tr key={c.address} className="group border-t border-rule/70 transition-colors hover:bg-table/60">
                            <td className="data px-6 py-4 text-pencil sm:px-8">{i + 1}</td>
                            <td className="px-3 py-4">
                              <Link href={`/v/${c.address}`} className="link whitespace-nowrap font-semibold">
                                {shortAddr(c.address)}
                              </Link>
                            </td>
                            <td className="data px-3 py-4 text-right">
                              {c.result.pct === null ? (
                                <span className="text-pencil">no agent buys yet</span>
                              ) : (
                                <>
                                  <span className={c.result.usd >= 0 ? "text-ink-g" : "text-ink-r"}>{signed(c.result.usd)}</span>{" "}
                                  <span className="text-pencil">
                                    ({c.result.pct >= 0 ? "+" : "−"}
                                    {Math.abs(c.result.pct).toFixed(2)}%)
                                  </span>
                                </>
                              )}
                            </td>
                            <td className="data px-3 py-4 text-right">{money(c.usd)}</td>
                            <td className="data px-3 py-4 text-right">{c.trades}</td>
                            <td className="data px-6 py-4 text-right text-pencil sm:px-8">{c.since ? day(c.since) : "Not yet"}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  <p className="border-t border-rule px-6 py-4 text-[13px] text-pencil sm:px-8">
                    The agents&apos; result counts only trades the agents made: bought shares at today&apos;s pool price against what they cost (the 0.20% fee in), and sales against what those shares would be worth now. Deposits and withdrawals are not in it. Ranked by the result in percent of what the agents spent.
                  </p>
                </div>
              ) : (
                <div className="sheet relative grid items-center gap-8 overflow-hidden px-6 py-12 sm:px-12 sm:py-16 md:grid-cols-[1fr_auto]" data-reveal>
                  <span className="absolute inset-x-0 top-0 h-1 bg-[linear-gradient(90deg,var(--color-l-r),var(--color-l-g),var(--color-l-b))]" aria-hidden="true" />
                  <div className="max-w-2xl">
                    <h2 className="display text-[clamp(30px,3.6vw,48px)]">No vault on the board yet.</h2>
                    <p className="lede mt-4 text-graphite/70">A vault shows here only when its owner chooses to, from the desk. Nothing is listed by default.</p>
                  </div>
                  <Link href="/app" className="btn btn-ink has-go w-fit">
                    <Lbl>Open your vault</Lbl>
                    <Go />
                  </Link>
                </div>
              )}
            </div>
            <Footer />
          </Paper>
        </main>
      </PageTransition>
    </>
  );
}
