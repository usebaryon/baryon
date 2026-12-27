/**
 * The average price the agents paid for the shares of one stock that the vault still holds from
 * their buys. Shares deposited straight into the vault have no recorded price, so they are left out.
 * One function for the desk, which fires stop-loss and take-profit rules on it, and for the app.
 */

export type CostFill = { symbol: string; side: "buy" | "sell"; units: number; usd: number; at?: string };

export type Cost = { units: number; spent: number; avg: number };

/** Walks the fills oldest first. A sale takes shares out at the running average, so it leaves the average as it was. */
export function averageCost(fills: CostFill[], symbol: string): Cost | null {
  const mine = fills.filter((f) => f.symbol === symbol && f.units > 0);
  if (!mine.length) return null;
  const ordered = mine.every((f) => f.at) ? [...mine].sort((a, b) => Date.parse(a.at!) - Date.parse(b.at!)) : mine;
  let units = 0;
  let spent = 0;
  for (const f of ordered) {
    if (f.side === "buy") {
      units += f.units;
      spent += f.usd;
    } else if (units > 0) {
      const out = Math.min(f.units, units);
      spent -= spent * (out / units);
      units -= out;
    }
  }
  if (units <= 1e-9 || spent <= 0) return null;
  return { units, spent, avg: spent / units };
}
