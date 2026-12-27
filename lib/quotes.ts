/** One stock's price as every page shows it. */
export type Quote = {
  symbol: string;
  name: string;
  price: number; // USDG per share, pool spot
  avg30m: number; // USDG per share, 30-minute average
  vsDayAvg: number | null; // fraction: spot vs the 24-hour average price
};

/** One message on the live price line: whether the chain is answering, and the quotes that changed since the last one. */
export type Beat = { ok: boolean; q?: Quote[] };

const near = (a: number | null, b: number | null, by: number) => (a === null || b === null ? a === b : Math.abs(a - b) <= by);

/** The quotes in `next` that differ from what was last sent. Averages creep all the time, so they count only once they moved visibly. */
export function changedQuotes(sent: Quote[] | null, next: Quote[]): Quote[] {
  return next.filter((q) => {
    if (!(q.price > 0)) return false; // the pool did not answer this time: the last price stands
    const was = sent?.find((x) => x.symbol === q.symbol);
    return !was || was.price !== q.price || !near(was.vsDayAvg, q.vsDayAvg, 0.0002) || !near(was.avg30m, q.avg30m, q.avg30m * 0.0002);
  });
}

/** `quotes` with the changed ones put in place, in the same order. */
export function mergeQuotes(quotes: Quote[] | null, changed: Quote[]): Quote[] {
  if (!quotes) return changed;
  const out = quotes.map((q) => changed.find((x) => x.symbol === q.symbol) ?? q);
  return out.concat(changed.filter((x) => !quotes.some((q) => q.symbol === x.symbol)));
}

/** What a holding is worth at these prices; its last known worth when a price is missing. */
export function worth(h: { name: string; units: number; usd: number }, quotes: Quote[] | null): number {
  if (h.name === "USDG") return h.usd;
  const price = quotes?.find((q) => q.symbol === h.name)?.price ?? 0;
  return price > 0 ? h.units * price : h.usd;
}
