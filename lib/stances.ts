import "server-only";
import { cacheLife } from "next/cache";
import { priceHistory } from "./history";
import { listBriefs, type Stance } from "./store";

export type StanceMark = { day: string; at: number; stance: Stance; reason: string; price: number | null; next: number | null; week: number | null };
export type StanceSeries = { symbol: string; days: number; line: [number, number][]; marks: StanceMark[] };

const DAY = 86_400_000;

/**
 * Every stance the Researcher gave a stock, set against the pool's own hourly prices: the price when
 * the brief came out, 24 hours later and a week later, where the pool's record reaches. So a reader can judge the
 * brief by what followed it. Only stored briefs and on-chain prices are used.
 */
export async function stanceHistory(): Promise<StanceSeries[]> {
  "use cache";
  cacheLife("hours");
  const briefs = await listBriefs(60).catch(() => []);
  const bySymbol = new Map<string, { day: string; at: number; stance: Stance; reason: string }[]>();
  for (const b of briefs) {
    for (const n of b.notes) {
      const list = bySymbol.get(n.symbol) ?? [];
      list.push({ day: b.id, at: Date.parse(b.created_at), stance: n.stance, reason: n.reason });
      bySymbol.set(n.symbol, list);
    }
  }
  const symbols = [...bySymbol.keys()].sort((a, b) => bySymbol.get(b)!.length - bySymbol.get(a)!.length).slice(0, 14);
  const histories = await Promise.all(symbols.map((x) => priceHistory(x).catch(() => ({ points: [], days: 0 }))));
  const out: StanceSeries[] = [];
  for (const [k, symbol] of symbols.entries()) {
    const { points, days } = histories[k];
    const near = (t: number) => {
      if (!points.length || t < points[0].t - 3_600_000 || t > points[points.length - 1].t + 3_600_000) return null;
      let best = points[0];
      for (const p of points) if (Math.abs(p.t - t) < Math.abs(best.t - t)) best = p;
      return best.price;
    };
    const marks = bySymbol
      .get(symbol)!
      .sort((a, b) => a.at - b.at)
      .map((m) => ({ ...m, price: near(m.at), next: near(m.at + DAY), week: near(m.at + 7 * DAY) }));
    const line = points.filter((_, i) => i % 3 === 0 || i === points.length - 1).map((p) => [p.t, Math.round(p.price * 100) / 100] as [number, number]);
    out.push({ symbol, days, line, marks });
  }
  return out;
}
