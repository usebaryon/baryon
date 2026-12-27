import "server-only";
import { parseAbi } from "viem";
import { publicClient, USDG } from "./chain";
import { MARKETS } from "./markets";
import type { Quote } from "./quotes";

export const poolAbi = parseAbi([
  "function slot0() view returns (uint160 sqrtPriceX96, int24 tick, uint16, uint16, uint16, uint8, bool)",
  "function observe(uint32[] secondsAgos) view returns (int56[] tickCumulatives, uint160[])",
]);

export type { Quote };

/** USDG per one stock token from a Uniswap v3 tick. Both sides are normalised to whole units. */
export function priceFromTick(tick: number, usdIsToken0: boolean) {
  const raw = Math.pow(1.0001, tick); // token1 per token0 in base units
  // USDG has 6 decimals, stock tokens 18
  return usdIsToken0 ? 1e12 / raw : raw * 1e12;
}

const SPOT_MS = 1_000; // callers inside the same second share one read of the chain
const AVERAGES_MS = 30_000; // a 30-minute and a 24-hour average hardly move in half a minute
const AVERAGES_MAX_MS = 300_000;

type Averages = { m30: number | null; h24: number | null }[];
const usdIs0 = MARKETS.map((mk) => USDG.toLowerCase() < mk.token.toLowerCase());

let averages: { at: number; data: Averages } | null = null;
async function getAverages(): Promise<Averages> {
  if (averages && Date.now() - averages.at < AVERAGES_MS) return averages.data;
  const res = await publicClient
    .multicall({
      contracts: MARKETS.flatMap((mk) => [1800, 86400].map((secs) => ({ address: mk.pool, abi: poolAbi, functionName: "observe", args: [[secs, 0]] }) as const)),
      allowFailure: true,
    })
    .catch(() => null);
  const mean = (i: number, secs: number, usd0: boolean) => {
    const r = res?.[i];
    if (r?.status !== "success") return null;
    const [c] = r.result as readonly [readonly bigint[], readonly bigint[]];
    return priceFromTick(Math.floor(Number(c[1] - c[0]) / secs), usd0);
  };
  const data = MARKETS.map((_, i) => ({ m30: mean(i * 2, 1800, usdIs0[i]), h24: mean(i * 2 + 1, 86400, usdIs0[i]) }));
  if (data.every((a) => a.m30 !== null)) averages = { at: Date.now(), data };
  // a read that failed: the averages of a few minutes ago are still right
  else if (averages && Date.now() - averages.at < AVERAGES_MAX_MS) return averages.data;
  return data;
}

let spot: { at: number; data: Quote[] } | null = null;
let reading: Promise<Quote[]> | null = null;

/** Every stock's price straight from its pool, never more than a second old. */
export async function getQuotes(): Promise<Quote[]> {
  if (spot && Date.now() - spot.at < SPOT_MS) return spot.data;
  reading ??= readQuotes().finally(() => (reading = null));
  return reading;
}

async function readQuotes(): Promise<Quote[]> {
  const [slots, avgs] = await Promise.all([
    publicClient.multicall({ contracts: MARKETS.map((mk) => ({ address: mk.pool, abi: poolAbi, functionName: "slot0" }) as const), allowFailure: true }),
    getAverages(),
  ]);
  const data = MARKETS.map((mk, i): Quote => {
    const slot = slots[i];
    const price = slot.status === "success" ? priceFromTick(Number(slot.result[1]), usdIs0[i]) : 0;
    const { m30, h24 } = avgs[i];
    return { symbol: mk.symbol, name: mk.name, price, avg30m: m30 ?? price, vsDayAvg: h24 === null || !price ? null : price / h24 - 1 };
  });
  // a pool that did not answer is read again on the next call, not kept as $0
  if (data.every((q) => q.price > 0)) spot = { at: Date.now(), data };
  return data;
}
