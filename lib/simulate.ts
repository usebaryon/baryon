/**
 * Runs one order over the past: hour by hour through a pool's own price record, with the same
 * condition check the desk uses, the order's cooldown or schedule, and the 0.20% desk fee.
 * It says what the order would have done, not what it will do. Pure, so it can be tested.
 */
import { checkRule, type RuleStance, type RuleTrigger } from "./rules";

export type SimPoint = { t: number; price: number; avg24: number | null };

export type SimOrder = {
  kind: "rule" | "dca" | "rebalance";
  side: "buy" | "sell";
  amount_usd: number;
  sell_all: boolean;
  trigger: RuleTrigger | null;
  every_hours: number;
  cooldown_hours: number;
};

export type SimFill = { t: number; price: number; usd: number; units: number };

export type SimResult =
  | { ok: false; reason: string }
  | {
      ok: true;
      from: number;
      to: number;
      side: "buy" | "sell";
      fills: SimFill[];
      usd: number; // spent on buys (fee in), or received from sales (fee out)
      units: number;
      avgPrice: number | null;
      priceNow: number;
      worthNow: number; // the bought shares at the last price, or the sold shares at the last price
      result: number; // buys: worth now - spent; sales: received - worth now
      pct: number | null;
      basis: "paid" | "start" | null; // stop-loss / take-profit measured from the agents' price, or the window's first price
    };

const FEE = 0.002;

/**
 * `stances` maps a UTC day (YYYY-MM-DD) to the Researcher's stance on the stock that day.
 * `cost` is the average price the agents paid, for stop-loss and take-profit; without it
 * those rules are measured from the first price in the window, as if bought then.
 */
export function simulate(o: SimOrder, points: SimPoint[], opts: { stances?: Map<string, RuleStance>; cost?: number | null } = {}): SimResult {
  if (o.kind === "rebalance") return { ok: false, reason: "A target mix depends on the whole vault, so it is not run over the past." };
  if (points.length < 2) return { ok: false, reason: "The pool has no price record to run this over yet." };
  const costRule = o.trigger?.kind === "below_cost" || o.trigger?.kind === "above_cost";
  const cost = costRule ? (opts.cost ?? points[0].price) : null;
  const fills: SimFill[] = [];
  let last = -Infinity;
  let soldAll = false;

  for (const p of points) {
    let fire = false;
    if (o.kind === "dca") fire = p.t - last >= o.every_hours * 3_600_000 - 1;
    else if (o.trigger && p.t - last >= o.cooldown_hours * 3_600_000 - 1 && !soldAll) {
      const day = new Date(p.t).toISOString().slice(0, 10);
      const stance = opts.stances?.get(day);
      const r = checkRule(
        o.trigger,
        "",
        { price: p.price, vsDayAvg: p.avg24 ? p.price / p.avg24 - 1 : null, cost },
        stance ? { stance, reason: "" } : null,
      );
      fire = r.met;
    }
    if (!fire) continue;
    last = p.t;
    if (o.side === "buy") {
      const usd = o.amount_usd;
      fills.push({ t: p.t, price: p.price, usd, units: (usd * (1 - FEE)) / p.price });
    } else if (o.sell_all) {
      // every share goes at the first fire; the size of the holding is the vault's, so only the moment is shown
      fills.push({ t: p.t, price: p.price, usd: 0, units: 0 });
      soldAll = true;
    } else {
      const usd = o.amount_usd * (1 - FEE);
      fills.push({ t: p.t, price: p.price, usd, units: o.amount_usd / p.price });
    }
  }

  const priceNow = points[points.length - 1].price;
  const units = fills.reduce((s, f) => s + f.units, 0);
  const usd = fills.reduce((s, f) => s + f.usd, 0);
  const worthNow = units * priceNow;
  const result = o.side === "buy" ? worthNow - usd : usd - worthNow;
  const base = o.side === "buy" ? usd : worthNow;
  return {
    ok: true,
    from: points[0].t,
    to: points[points.length - 1].t,
    side: o.side,
    fills,
    usd,
    units,
    avgPrice: units > 0 ? (o.side === "buy" ? (usd * (1 - FEE)) / units : usd / (1 - FEE) / units) : null,
    priceNow,
    worthNow,
    result,
    pct: base > 0 ? (result / base) * 100 : null,
    basis: costRule ? (opts.cost ? "paid" : "start") : null,
  };
}
