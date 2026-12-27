import "server-only";
import { cacheLife } from "next/cache";
import { getAddress, isAddress } from "viem";
import { isFactoryVault } from "../auth";
import { getQuotes } from "../prices";
import { isListed, listFills } from "../store";
import { vaultHoldings, type Holding } from "./value";

export type ShareTrade = { at: string; agent: string; text: string; tx: string | null };

export type VaultCard = {
  address: string;
  usd: number;
  holdings: Holding[];
  trades: number;
  byAgent: { trader: number; saver: number };
  since: string | null;
  recent: ShareTrade[];
  /** What the agents' trades come to at today's prices: bought shares against what they cost, sales against what the shares would be worth now. */
  result: { usd: number; spent: number; pct: number | null };
  listed: boolean;
};

/**
 * Everything a public share page and its card show about one vault, all read from chain and
 * the desk's own log. Null for an address the BARYON factory did not open. Cached for minutes.
 */
export async function vaultCard(address: string): Promise<VaultCard | null> {
  "use cache";
  cacheLife("minutes");
  if (!isAddress(address)) return null;
  const vault = getAddress(address);
  if (!(await isFactoryVault(vault))) return null;
  const [quotes, fills, listed] = await Promise.all([getQuotes(), listFills(vault).catch(() => []), isListed(vault).catch(() => false)]);
  const holdings = (await vaultHoldings(vault, quotes)).filter((h) => h.usd >= 0.01).sort((a, b) => (a.name === "USDG" ? -1 : b.name === "USDG" ? 1 : b.usd - a.usd));
  let usd = 0;
  let spent = 0;
  for (const f of fills) {
    const x = f.fill;
    const price = x ? quotes.find((q) => q.symbol === x.symbol)?.price : undefined;
    if (!x || !price) continue;
    if (x.side === "buy") {
      usd += x.units * price - x.usd;
      spent += x.usd;
    } else usd += x.usd - x.units * price;
  }
  const oldest = fills.reduce<string | null>((m, f) => (!m || f.at < m ? f.at : m), null);
  return {
    address: vault,
    usd: holdings.reduce((s, h) => s + h.usd, 0),
    holdings,
    trades: fills.length,
    byAgent: { trader: fills.filter((f) => f.agent === "trader").length, saver: fills.filter((f) => f.agent === "saver").length },
    since: oldest,
    recent: [...fills]
      .sort((a, b) => (a.at < b.at ? 1 : -1))
      .slice(0, 6)
      .map((f) => ({ at: f.at, agent: f.agent, text: f.text, tx: f.tx })),
    result: { usd, spent, pct: spent > 0 ? (usd / spent) * 100 : null },
    listed,
  };
}
