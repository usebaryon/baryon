/**
 * The practice vault: the desk's own order logic run against live pool prices, on pretend USDG
 * kept in the visitor's browser. No wallet, no transaction, nothing on chain. It mirrors the real
 * desk: the same rule check, schedule, cooldown, target-mix step, 0.20% fee, per-trade size and
 * daily budget. Pure, so the tests and the server run the same code.
 */
import { averageCost, type CostFill } from "./cost";
import { rebalanceStep } from "./rebalance";
import { checkRule, type RuleStance, type RuleTrigger, type TodayNote } from "./rules";

export const DEMO_START = 1000; // pretend USDG a practice vault opens with
export const DEMO_LIMITS = { maxTrade: 100, dailyCap: 300 } as const;
export const DEMO_MAX_ORDERS = 8;
const FEE = 0.002;
const H = 3_600_000;

export type DemoOrder = {
  id: string;
  kind: "rule" | "dca" | "rebalance";
  text: string;
  symbol: string;
  side: "buy" | "sell";
  amount_usd: number;
  trigger: RuleTrigger | null;
  every_hours: number | null;
  cooldown_hours: number;
  next_at: string | null;
  last_fired_at: string | null;
  retry_at?: string | null;
  sell_all?: boolean;
  targets?: { symbol: string; pct: number }[] | null;
  band_pct?: number | null;
  created_at: string;
};

export type DemoFill = { id: string; at: string; order_id: string; agent: "trader" | "saver"; symbol: string; side: "buy" | "sell"; units: number; usd: number; fee: number; price: number };
export type DemoEvent = { id: string; at: string; order_id: string | null; agent: "trader" | "saver" | "desk"; kind: "trade" | "skip" | "note"; text: string };

export type DemoState = {
  v: 1;
  started_at: string;
  cash: number;
  units: { [symbol: string]: number };
  orders: DemoOrder[];
  fills: DemoFill[];
  log: DemoEvent[];
  last_run: string | null;
};

export type DemoQuote = { symbol: string; price: number; vsDayAvg: number | null };

export function newDemo(now: number): DemoState {
  return { v: 1, started_at: new Date(now).toISOString(), cash: DEMO_START, units: {}, orders: [], fills: [], log: [], last_run: null };
}

const money = (n: number) => `$${n.toFixed(2)}`;

/** What the practice vault is worth at these prices: pretend USDG plus every share at its pool price. */
export function demoValue(s: DemoState, quotes: DemoQuote[]) {
  const rows = Object.entries(s.units)
    .filter(([, u]) => u > 1e-9)
    .map(([symbol, units]) => {
      const price = quotes.find((q) => q.symbol === symbol)?.price ?? 0;
      return { symbol, units, price, usd: units * price };
    });
  const total = s.cash + rows.reduce((a, r) => a + r.usd, 0);
  return { total, rows, change: total - DEMO_START };
}

/** USDG moved today (UTC) by practice trades: the daily budget counts it the way the vault does. */
function usedToday(s: DemoState, now: number) {
  const day = new Date(now).toISOString().slice(0, 10);
  return s.fills.filter((f) => f.at.slice(0, 10) === day).reduce((a, f) => a + (f.side === "buy" ? f.usd : f.usd + f.fee), 0);
}

let seq = 0;
const id = (now: number) => `${now.toString(36)}-${(seq++).toString(36)}`;

/**
 * One desk run over the practice vault. `notes` holds today's Researcher stance per stock.
 * Returns a new state; the old one is left untouched.
 */
export function runDemo(prev: DemoState, quotes: DemoQuote[], notes: Map<string, RuleStance>, now: number) {
  const s: DemoState = structuredClone(prev);
  const at = new Date(now).toISOString();
  let filled = 0;
  let skipped = 0;
  const log = (e: Omit<DemoEvent, "id" | "at">) => s.log.unshift({ id: id(now), at, ...e });
  const priceOf = (sym: string) => quotes.find((q) => q.symbol === sym && q.price > 0);
  const costFills = (): CostFill[] => s.fills.map((f) => ({ symbol: f.symbol, side: f.side, units: f.units, usd: f.usd, at: f.at }));

  const trade = (o: DemoOrder, agent: "trader" | "saver", symbol: string, side: "buy" | "sell", wantUsd: number, why: string, all = false): string | null => {
    const q = priceOf(symbol)!;
    const left = DEMO_LIMITS.dailyCap - usedToday(s, now);
    if (left < 1) return "today's budget is used up";
    const cap = Math.min(DEMO_LIMITS.maxTrade, left);
    if (side === "buy") {
      const usd = Math.min(wantUsd, cap);
      if (usd < 1) return "the amount is under $1";
      if (s.cash < usd) return `the practice vault has ${money(s.cash)} of USDG, not ${money(usd)}`;
      const fee = usd * FEE;
      const units = (usd - fee) / q.price;
      s.cash -= usd;
      s.units[symbol] = (s.units[symbol] ?? 0) + units;
      s.fills.push({ id: id(now), at, order_id: o.id, agent, symbol, side, units, usd, fee, price: q.price });
      log({ order_id: o.id, agent, kind: "trade", text: `Bought ${money(usd)} of ${symbol} at ${money(q.price)} (${why}).` });
      return null;
    }
    const held = s.units[symbol] ?? 0;
    if (held <= 1e-9) return `the practice vault holds no ${symbol}`;
    let units = all ? held : Math.min(held, wantUsd / q.price);
    if (units * q.price > cap) units = cap / q.price; // a sale stays inside the size and daily limits, as in a real vault
    const gross = units * q.price;
    if (gross < 1) return "the sale is under $1";
    const fee = gross * FEE;
    s.units[symbol] = held - units;
    if (s.units[symbol] < 1e-9) delete s.units[symbol];
    s.cash += gross - fee;
    s.fills.push({ id: id(now), at, order_id: o.id, agent, symbol, side, units, usd: gross - fee, fee, price: q.price });
    log({ order_id: o.id, agent, kind: "trade", text: `Sold ${money(gross)} of ${symbol} at ${money(q.price)} (${why}).` });
    return null;
  };

  for (const o of s.orders) {
    if (o.retry_at && Date.parse(o.retry_at) > now) continue;
    const agent: "trader" | "saver" = o.kind === "rule" ? "trader" : "saver";
    const skip = (why: string) => {
      skipped++;
      log({ order_id: o.id, agent, kind: "skip", text: `Skipped: ${why}.` });
      if (o.kind === "dca") o.next_at = new Date(now + Math.min(o.every_hours ?? 24, 24) * H).toISOString();
      else o.retry_at = new Date(now + Math.max(1, o.cooldown_hours) * H).toISOString();
    };

    if (o.kind === "rebalance") {
      if (o.last_fired_at && now - Date.parse(o.last_fired_at) < o.cooldown_hours * H) continue;
      const targets = o.targets ?? [];
      if (targets.some((t) => t.symbol !== "USDG" && !priceOf(t.symbol))) continue;
      const holdings = [{ name: "USDG", usd: s.cash }, ...Object.entries(s.units).map(([sym, u]) => ({ name: sym, usd: u * (priceOf(sym)?.price ?? 0) }))];
      const left = DEMO_LIMITS.dailyCap - usedToday(s, now);
      const step = rebalanceStep(holdings, targets, o.band_pct ?? 5, Math.min(DEMO_LIMITS.maxTrade, left, o.amount_usd));
      if (!step) continue;
      const err = trade(o, "saver", step.symbol, step.side, step.usd, `rebalance: ${step.reason}`);
      if (err) skip(err);
      else {
        filled++;
        o.last_fired_at = at;
      }
      continue;
    }

    const q = priceOf(o.symbol);
    if (!q) continue; // no price this run: looked at again next run
    let why: string;
    if (o.kind === "dca") {
      if (o.next_at && Date.parse(o.next_at) > now) continue;
      why = `scheduled, every ${o.every_hours}h`;
    } else {
      if (!o.trigger) continue;
      if (o.last_fired_at && now - Date.parse(o.last_fired_at) < o.cooldown_hours * H) continue;
      const cost = o.trigger.kind === "below_cost" || o.trigger.kind === "above_cost" ? (averageCost(costFills(), o.symbol)?.avg ?? null) : null;
      const stance = notes.get(o.symbol);
      const note: TodayNote = stance ? { stance, reason: "" } : null;
      const r = checkRule(o.trigger, o.symbol, { price: q.price, vsDayAvg: q.vsDayAvg, cost }, note);
      if (!r.met) continue;
      why = r.reason;
    }
    const err = trade(o, agent, o.symbol, o.side, o.amount_usd, why, Boolean(o.sell_all));
    if (err) {
      skip(err);
      continue;
    }
    filled++;
    if (o.kind === "dca") o.next_at = new Date(now + (o.every_hours ?? 24) * H).toISOString();
    else o.last_fired_at = at;
    o.retry_at = null;
  }

  if (!filled && !skipped) log({ order_id: null, agent: "desk", kind: "note", text: s.orders.length ? "Checked every order: nothing is due at these prices." : "No orders yet. Add one and run the desk." });
  s.last_run = at;
  s.log = s.log.slice(0, 80);
  s.fills = s.fills.slice(-400);
  return { state: s, filled, skipped };
}

/** Keeps only the fields a practice vault uses, with sane numbers, from whatever the browser sent back. */
export function cleanDemo(x: unknown): DemoState | null {
  if (!x || typeof x !== "object") return null;
  const d = x as Partial<DemoState>;
  if (d.v !== 1 || typeof d.cash !== "number" || !Number.isFinite(d.cash) || d.cash < 0 || d.cash > 1e7) return null;
  if (!Array.isArray(d.orders) || d.orders.length > DEMO_MAX_ORDERS || !Array.isArray(d.fills) || !Array.isArray(d.log)) return null;
  const units: { [k: string]: number } = {};
  for (const [k, v] of Object.entries(d.units ?? {})) if (/^[A-Z]{1,6}$/.test(k) && typeof v === "number" && Number.isFinite(v) && v >= 0 && v < 1e9) units[k] = v;
  return {
    v: 1,
    started_at: typeof d.started_at === "string" ? d.started_at : new Date().toISOString(),
    cash: d.cash,
    units,
    orders: d.orders.filter((o) => o && typeof o.id === "string" && ["rule", "dca", "rebalance"].includes(o.kind)).slice(0, DEMO_MAX_ORDERS),
    fills: d.fills.filter((f) => f && typeof f.usd === "number" && typeof f.units === "number").slice(-400),
    log: d.log.filter((e) => e && typeof e.text === "string").slice(0, 80),
    last_run: typeof d.last_run === "string" ? d.last_run : null,
  };
}
