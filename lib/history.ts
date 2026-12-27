import "server-only";
import { cacheLife } from "next/cache";
import { publicClient, USDG } from "./chain";
import { bySymbol } from "./markets";
import { poolAbi, priceFromTick } from "./prices";

/** One hour of a pool: its average price over that hour and over the 24 hours before it. */
export type PricePoint = { t: number; price: number; avg24: number | null };

const HOUR = 3600;
const MAX_DAYS = 30;

/**
 * Hourly prices for one stock, read from its Uniswap v3 pool's own price oracle. Each point is the
 * pool's time-weighted average over that hour, the same kind of number the vault trades against.
 * The oracle keeps a limited past, so the series covers as many days (up to 30) as the pool has.
 */
export async function priceHistory(symbol: string): Promise<{ points: PricePoint[]; days: number; asOf: number }> {
  "use cache";
  cacheLife("hours");
  const mk = bySymbol(symbol);
  if (!mk) return { points: [], days: 0, asOf: Date.now() };
  const usdIs0 = USDG.toLowerCase() < mk.token.toLowerCase();

  // how far back the oracle reaches, in whole days: a binary search, since a pool that covers d days covers every shorter span
  const reaches = (d: number) =>
    publicClient
      .readContract({ address: mk.pool, abi: poolAbi, functionName: "observe", args: [[d * 86400, 0]] })
      .then(() => true)
      .catch(() => false);
  let days = 0;
  let lo = 1;
  let hi = MAX_DAYS;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (await reaches(mid)) {
      days = mid;
      lo = mid + 1;
    } else hi = mid - 1;
  }
  if (!days) return { points: [], days: 0, asOf: Date.now() };

  // one hour short of the reach found, so a block mined between the two reads cannot push the oldest point out of range
  const hours = Math.max(1, days * 24 - 1);
  const asOf = Math.floor(Date.now() / 1000);
  const ago = Array.from({ length: hours + 1 }, (_, i) => (hours - i) * HOUR);
  // read in slices of two days, side by side: one call over hundreds of points can outrun an RPC's time limit
  const slices: number[][] = [];
  for (let i = 0; i < ago.length; i += 48) slices.push(ago.slice(i, i + 48));
  const parts = await Promise.all(
    slices.map((args) => publicClient.readContract({ address: mk.pool, abi: poolAbi, functionName: "observe", args: [args] }) as Promise<readonly [readonly bigint[], readonly bigint[]]>),
  );
  const cum = parts.flatMap((x) => x[0]);

  const points: PricePoint[] = [];
  for (let i = 0; i < hours; i++) {
    const tick = Math.floor(Number(cum[i + 1] - cum[i]) / HOUR);
    const day = i + 1 >= 24 ? Math.floor(Number(cum[i + 1] - cum[i + 1 - 24]) / (24 * HOUR)) : null;
    points.push({
      t: (asOf - ago[i + 1]) * 1000,
      price: priceFromTick(tick, usdIs0),
      avg24: day === null ? null : priceFromTick(day, usdIs0),
    });
  }
  return { points, days, asOf: asOf * 1000 };
}
