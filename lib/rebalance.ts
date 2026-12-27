/**
 * Target allocation: the owner names a mix ("keep 40% NVDA, 30% SPY, 30% USDG") and the Saver
 * trades the vault back toward it whenever an asset drifts past the band. Only the assets named
 * are managed; anything else the vault holds is left alone. Pure, so the desk and the app agree.
 */

export type Target = { symbol: string; pct: number };
export type HoldingValue = { name: string; usd: number };

export type Drift = { symbol: string; target: number; now: number; usd: number };

/** Each named asset's share of the managed part of the vault, against its target, in percent. */
export function drifts(holdings: HoldingValue[], targets: Target[]): { total: number; rows: Drift[] } {
  const value = (s: string) => holdings.find((h) => h.name === s)?.usd ?? 0;
  const total = targets.reduce((sum, t) => sum + value(t.symbol), 0);
  return {
    total,
    rows: targets.map((t) => ({ symbol: t.symbol, target: t.pct, usd: value(t.symbol), now: total > 0 ? (value(t.symbol) / total) * 100 : 0 })),
  };
}

export type Step = { symbol: string; side: "buy" | "sell"; usd: number; reason: string };

/**
 * The one trade that moves the mix furthest back toward its targets, or null while every asset
 * sits within `band` points of its target. Sales come first, so a buy always has the USDG for it.
 * `cap` is the most one trade may move (the vault's size per trade and what is left of today's budget).
 */
export function rebalanceStep(holdings: HoldingValue[], targets: Target[], band: number, cap: number): Step | null {
  const { total, rows } = drifts(holdings, targets);
  if (total < 1) return null;
  const worst = Math.max(...rows.map((r) => Math.abs(r.now - r.target)));
  if (worst < band) return null;
  const gap = (r: Drift) => ((r.now - r.target) / 100) * total; // + over target, - under, in USDG
  const stocks = rows.filter((r) => r.symbol !== "USDG");
  const cash = rows.find((r) => r.symbol === "USDG");

  const over = stocks.filter((r) => gap(r) >= 1).sort((a, b) => gap(b) - gap(a))[0];
  if (over) {
    const usd = Math.min(gap(over), cap);
    if (usd >= 1) return { symbol: over.symbol, side: "sell", usd, reason: `${over.symbol} was ${over.now.toFixed(1)}% of the mix against a ${over.target}% target` };
  }
  const under = stocks.filter((r) => gap(r) <= -1).sort((a, b) => gap(a) - gap(b))[0];
  if (under) {
    // a buy spends USDG; when USDG is itself a target, only what sits above its target
    const spare = cash ? Math.max(0, gap(cash)) : (holdings.find((h) => h.name === "USDG")?.usd ?? 0);
    const usd = Math.min(-gap(under), cap, spare);
    if (usd >= 1) return { symbol: under.symbol, side: "buy", usd, reason: `${under.symbol} was ${under.now.toFixed(1)}% of the mix against a ${under.target}% target` };
  }
  return null;
}

/** "40% NVDA, 30% SPY, 30% USDG" in the restatement. */
export function describeTargets(targets: Target[]) {
  return targets.map((t) => `${t.pct}% ${t.symbol}`).join(", ");
}
