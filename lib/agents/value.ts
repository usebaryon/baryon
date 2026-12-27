import "server-only";
import { erc20Abi, formatUnits, type Address } from "viem";
import { publicClient, USDG, USDG_DECIMALS } from "../chain";
import { MARKETS } from "../markets";
import type { Quote } from "../prices";
import { addSnapshot, lastSnapshot } from "../store";

export type Holding = { name: string; units: number; usd: number };

/** What the vault holds, read from chain: USDG first, then every stock with a balance, valued at today's pool price. */
export async function vaultHoldings(vault: Address, quotes: Quote[]): Promise<Holding[]> {
  const balances = (await publicClient.multicall({
    allowFailure: false,
    contracts: [USDG, ...MARKETS.map((m) => m.token)].map((token) => ({ address: token, abi: erc20Abi, functionName: "balanceOf", args: [vault] }) as const),
  })) as bigint[];
  const cash = Number(formatUnits(balances[0], USDG_DECIMALS));
  const out: Holding[] = [{ name: "USDG", units: cash, usd: cash }];
  MARKETS.forEach((m, i) => {
    if (balances[i + 1] === 0n) return;
    const q = quotes.find((x) => x.symbol === m.symbol);
    const units = Number(formatUnits(balances[i + 1], 18));
    out.push({ name: m.symbol, units, usd: q ? units * q.price : 0 });
  });
  return out;
}

/** USDG plus every stock at today's pool price, read from chain. */
export async function vaultValue(vault: Address, quotes: Quote[]) {
  return (await vaultHoldings(vault, quotes)).reduce((s, h) => s + h.usd, 0);
}

const EVERY_MS = 55 * 60_000;

/**
 * Writes the vault's value if the last snapshot is older than an hour, or at once when `force`
 * (after a trade). The value chart is drawn only from these, so it never shows a made-up point.
 */
export async function snapshotVault(vault: Address, quotes: Quote[], force = false) {
  const last = await lastSnapshot(vault);
  const now = Date.now();
  if (!force && last && now - Date.parse(last.at) < EVERY_MS) return last;
  const usd = await vaultValue(vault, quotes);
  const snap = { vault: vault.toLowerCase(), at: new Date(now).toISOString(), usd: Math.round(usd * 100) / 100 };
  await addSnapshot(snap);
  return snap;
}
