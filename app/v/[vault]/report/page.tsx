import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getAddress, isAddress } from "viem";
import { Footer, Header } from "@/components/Chrome";
import { PageHero, Paper } from "@/components/PageHero";
import { PageTransition } from "@/components/PageTransition";
import { ReportActions } from "@/components/ReportActions";
import { isFactoryVault } from "@/lib/auth";
import { explorer } from "@/lib/chain";
import { listFills, listSnapshots, type Fill } from "@/lib/store";

export const instant = false;

const money = (n: number) => `$${n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const units = (n: number) => n.toLocaleString("en-US", { maximumFractionDigits: 6 });
const shortAddr = (a: string) => `${a.slice(0, 6)}…${a.slice(-4)}`.toLowerCase();
const when = (iso: string) => new Date(iso).toLocaleString("en-US", { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit", hour12: false, timeZone: "UTC" });
const monthName = (m: string) => new Date(`${m}-01T00:00:00Z`).toLocaleDateString("en-US", { month: "long", year: "numeric", timeZone: "UTC" });
const AGENT: Record<string, string> = { trader: "Trader", saver: "Saver", researcher: "Researcher" };

export async function generateMetadata({ params }: { params: Promise<{ vault: string }> }): Promise<Metadata> {
  const { vault } = await params;
  return { title: isAddress(vault) ? `Monthly report · ${shortAddr(vault)}` : "Report", robots: { index: false } };
}

export default async function ReportPage({ params, searchParams }: { params: Promise<{ vault: string }>; searchParams: Promise<{ m?: string }> }) {
  return (
    <>
      <Header />
      <PageTransition>
        <main className="page report flex flex-1 flex-col bg-void">
          <Body params={params} searchParams={searchParams} />
        </main>
      </PageTransition>
      <Footer />
    </>
  );
}

type Row = { at: string; agent: string; tx: string | null } & Fill;

async function Body({ params, searchParams }: { params: Promise<{ vault: string }>; searchParams: Promise<{ m?: string }> }) {
  const [{ vault: raw }, { m }] = await Promise.all([params, searchParams]);
  if (!isAddress(raw)) notFound();
  const vault = getAddress(raw);
  if (!(await isFactoryVault(vault).catch(() => false))) notFound();

  const all: Row[] = (await listFills(vault).catch(() => [])).filter((e) => e.fill).map((e) => ({ at: e.at, agent: e.agent, tx: e.tx, ...(e.fill as Fill) }));
  const months = [...new Set(all.map((r) => r.at.slice(0, 7)))].sort().reverse();
  const now = new Date().toISOString().slice(0, 7);
  const month = m && /^\d{4}-(0[1-9]|1[0-2])$/.test(m) ? m : (months[0] ?? now);
  const rows = all.filter((r) => r.at.startsWith(month));
  const start = `${month}-01T00:00:00.000Z`;
  const next = new Date(Date.UTC(+month.slice(0, 4), +month.slice(5, 7), 1)).toISOString();
  const snaps = (await listSnapshots(vault, start).catch(() => [])).filter((s) => s.at < next);
  const first = snaps[0];
  const last = snaps[snaps.length - 1];

  const bought = rows.filter((r) => r.side === "buy").reduce((s, r) => s + r.usd, 0);
  const sold = rows.filter((r) => r.side === "sell").reduce((s, r) => s + r.usd, 0);
  const fees = rows.reduce((s, r) => s + r.fee, 0);
  const bySymbol = new Map<string, { buys: number; sells: number; bought: number; sold: number; unitsIn: number; unitsOut: number }>();
  for (const r of rows) {
    const b = bySymbol.get(r.symbol) ?? { buys: 0, sells: 0, bought: 0, sold: 0, unitsIn: 0, unitsOut: 0 };
    if (r.side === "buy") {
      b.buys++;
      b.bought += r.usd;
      b.unitsIn += r.units;
    } else {
      b.sells++;
      b.sold += r.usd;
      b.unitsOut += r.units;
    }
    bySymbol.set(r.symbol, b);
  }

  const stats: [string, string][] = [
    ["Trades", String(rows.length)],
    ["Bought", money(bought)],
    ["Sold", money(sold)],
    ["Desk fees", money(fees)],
  ];
  const csv = [
    ["time_utc", "agent", "side", "symbol", "shares", "price_usd", "usdg", "fee_usdg", "tx"].join(","),
    ...rows.map((r) => [r.at, r.agent, r.side, r.symbol, r.units, r.price, r.usd, r.fee, r.tx ?? ""].join(",")),
  ].join("\n");

  return (
    <>
      <PageHero eyebrow={`Monthly report · vault ${shortAddr(vault)}`} title={monthName(month)} compact lede="Every trade the agents made in this vault this month, with prices and fees, from the desk's own log. Each trade links to its transaction.">
        <ReportActions csv={csv} file={`baryon-${shortAddr(vault).replace("…", "-")}-${month}.csv`} vault={vault} />
      </PageHero>
      <Paper>
        <div className="mx-auto flex w-full max-w-[1320px] flex-col gap-6 px-5 py-14 sm:px-8">
          {months.length > 1 ? (
            <nav className="no-print flex flex-wrap gap-1.5" aria-label="Month">
              {months.map((x) => (
                <Link key={x} href={`/v/${vault}/report?m=${x}`} className="pick" aria-current={x === month ? "page" : undefined} aria-pressed={x === month}>
                  {monthName(x)}
                </Link>
              ))}
            </nav>
          ) : null}

          <section className="sheet grid gap-px overflow-hidden bg-rule/60 sm:grid-cols-2 lg:grid-cols-4" aria-label="Summary">
            {stats.map(([k, v]) => (
              <div key={k} className="bg-sheet px-6 py-5">
                <div className="label">{k}</div>
                <div className="display mt-1.5 text-[28px] tabular-nums">{v}</div>
              </div>
            ))}
          </section>

          {first && last && first !== last ? (
            <p className="text-[14px] text-graphite/75">
              Vault value went from <b className="data">{money(first.usd)}</b> ({when(first.at)} UTC) to <b className="data">{money(last.usd)}</b> ({when(last.at)} UTC). That includes your own deposits and withdrawals, not only the agents&apos; trades.
            </p>
          ) : null}

          {bySymbol.size ? (
            <section className="sheet overflow-hidden" aria-labelledby="per-stock">
              <h2 id="per-stock" className="display px-6 pt-6 text-[22px] sm:px-8">
                By stock
              </h2>
              <div className="overflow-x-auto">
                <table className="mt-3 w-full min-w-[600px] text-left">
                  <thead>
                    <tr className="label border-t border-rule">
                      <th className="px-6 py-3 font-normal sm:px-8">Stock</th>
                      <th className="px-3 py-3 text-right font-normal">Bought</th>
                      <th className="px-3 py-3 text-right font-normal">Shares in</th>
                      <th className="px-3 py-3 text-right font-normal">Sold</th>
                      <th className="px-6 py-3 text-right font-normal sm:px-8">Shares out</th>
                    </tr>
                  </thead>
                  <tbody>
                    {[...bySymbol].map(([s, b]) => (
                      <tr key={s} className="border-t border-rule/70">
                        <td className="px-6 py-3 font-semibold sm:px-8">{s}</td>
                        <td className="data px-3 py-3 text-right">{b.buys ? `${money(b.bought)} · ${b.buys}×` : "—"}</td>
                        <td className="data px-3 py-3 text-right">{b.unitsIn ? units(b.unitsIn) : "—"}</td>
                        <td className="data px-3 py-3 text-right">{b.sells ? `${money(b.sold)} · ${b.sells}×` : "—"}</td>
                        <td className="data px-6 py-3 text-right sm:px-8">{b.unitsOut ? units(b.unitsOut) : "—"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          ) : null}

          <section className="sheet overflow-hidden" aria-labelledby="trades">
            <h2 id="trades" className="display px-6 pt-6 text-[22px] sm:px-8">
              Trades
            </h2>
            {rows.length ? (
              <div className="overflow-x-auto">
                <table className="mt-3 w-full min-w-[760px] text-left">
                  <thead>
                    <tr className="label border-t border-rule">
                      <th className="px-6 py-3 font-normal sm:px-8">Time (UTC)</th>
                      <th className="px-3 py-3 font-normal">Agent</th>
                      <th className="px-3 py-3 font-normal">Trade</th>
                      <th className="px-3 py-3 text-right font-normal">Price</th>
                      <th className="px-3 py-3 text-right font-normal">USDG</th>
                      <th className="px-3 py-3 text-right font-normal">Fee</th>
                      <th className="px-6 py-3 text-right font-normal sm:px-8">Tx</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((r, i) => (
                      <tr key={`${r.at}-${i}`} className="border-t border-rule/70">
                        <td className="data px-6 py-3 text-pencil sm:px-8">{when(r.at)}</td>
                        <td className="px-3 py-3">{AGENT[r.agent] ?? r.agent}</td>
                        <td className="px-3 py-3">
                          <span className={r.side === "buy" ? "text-ink-g" : "text-ink-r"}>{r.side === "buy" ? "Buy" : "Sell"}</span> {units(r.units)} {r.symbol}
                        </td>
                        <td className="data px-3 py-3 text-right">{money(r.price)}</td>
                        <td className="data px-3 py-3 text-right">{money(r.usd)}</td>
                        <td className="data px-3 py-3 text-right text-pencil">{money(r.fee)}</td>
                        <td className="data px-6 py-3 text-right sm:px-8">
                          {r.tx ? (
                            <a className="link" href={explorer(`tx/${r.tx}`)} target="_blank" rel="noreferrer">
                              {r.tx.slice(0, 8)}…
                            </a>
                          ) : (
                            "—"
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <p className="px-6 pb-7 pt-3 text-[14.5px] text-graphite/70 sm:px-8">No trades by the agents in {monthName(month)}.</p>
            )}
          </section>
          <p className="text-[12.5px] text-pencil">
            Prices are pool prices with the fee left out. For a buy, USDG is what was paid, fee included; for a sale, what was received after the fee. This report is a record of trades, not tax advice.
          </p>
        </div>
      </Paper>
    </>
  );
}
