import { test } from "node:test";
import assert from "node:assert/strict";
import { cleanDemo, DEMO_LIMITS, DEMO_START, demoValue, newDemo, runDemo, type DemoOrder } from "../lib/demo";

const T0 = Date.UTC(2026, 11, 28, 15, 0);
const base = (o: Partial<DemoOrder>): DemoOrder => ({
  id: o.id ?? "o1",
  kind: "dca",
  text: "",
  symbol: "SPY",
  side: "buy",
  amount_usd: 25,
  trigger: null,
  every_hours: 168,
  cooldown_hours: 24,
  next_at: null,
  last_fired_at: null,
  created_at: new Date(T0).toISOString(),
  ...o,
});
const quotes = [
  { symbol: "SPY", price: 500, vsDayAvg: 0 },
  { symbol: "NVDA", price: 100, vsDayAvg: -0.05 },
];

test("a scheduled buy fills once, with the fee, then waits a period", () => {
  const s = { ...newDemo(T0), orders: [base({})] };
  const r1 = runDemo(s, quotes, new Map(), T0);
  assert.equal(r1.filled, 1);
  assert.equal(r1.state.cash, DEMO_START - 25);
  assert.ok(Math.abs(r1.state.units.SPY - (25 * 0.998) / 500) < 1e-12);
  assert.equal(s.cash, DEMO_START, "the old state is untouched");
  const r2 = runDemo(r1.state, quotes, new Map(), T0 + 3_600_000);
  assert.equal(r2.filled, 0);
  const r3 = runDemo(r1.state, quotes, new Map(), T0 + 168 * 3_600_000);
  assert.equal(r3.filled, 1);
});

test("a dip rule fires on the same check as the desk, then cools down", () => {
  const s = { ...newDemo(T0), orders: [base({ kind: "rule", symbol: "NVDA", amount_usd: 50, trigger: { kind: "drop_from_avg", value: 4 } })] };
  const r = runDemo(s, quotes, new Map(), T0);
  assert.equal(r.filled, 1);
  assert.equal(runDemo(r.state, quotes, new Map(), T0 + 3_600_000).filled, 0);
  const calm = runDemo(s, [{ symbol: "NVDA", price: 100, vsDayAvg: -0.01 }], new Map(), T0);
  assert.equal(calm.filled, 0);
});

test("trades stay inside the per-trade size and the daily budget", () => {
  const orders = [1, 2, 3, 4].map((i) => base({ id: `o${i}`, amount_usd: 250 }));
  const r = runDemo({ ...newDemo(T0), orders }, quotes, new Map(), T0);
  assert.equal(r.filled, 3);
  assert.equal(r.skipped, 1);
  assert.ok(r.state.fills.every((f) => f.usd <= DEMO_LIMITS.maxTrade));
  assert.equal(DEMO_START - r.state.cash, DEMO_LIMITS.dailyCap);
});

test("a stop-loss sells every share once the price falls under cost", () => {
  let s = { ...newDemo(T0), orders: [base({ id: "buy", symbol: "NVDA", amount_usd: 50 })] };
  s = runDemo(s, quotes, new Map(), T0).state;
  s.orders.push(base({ id: "stop", kind: "rule", symbol: "NVDA", side: "sell", sell_all: true, trigger: { kind: "below_cost", value: 8 } }));
  const r = runDemo(s, [{ symbol: "NVDA", price: 90, vsDayAvg: null }, quotes[0]], new Map(), T0 + 3_600_000);
  assert.equal(r.filled, 1);
  assert.equal(r.state.units.NVDA, undefined);
  const sale = r.state.fills.at(-1)!;
  assert.equal(sale.side, "sell");
  assert.ok(Math.abs(sale.usd + sale.fee - sale.units * 90) < 1e-9);
});

test("a target mix takes one step toward its targets per run", () => {
  const s = { ...newDemo(T0), orders: [base({ kind: "rebalance", symbol: "MIX", amount_usd: 100_000, cooldown_hours: 1, targets: [{ symbol: "SPY", pct: 40 }, { symbol: "USDG", pct: 60 }], band_pct: 5 })] };
  const r = runDemo(s, quotes, new Map(), T0);
  assert.equal(r.filled, 1);
  assert.equal(r.state.fills[0].usd, 100);
  const v = demoValue(r.state, quotes);
  assert.ok(Math.abs(v.total - (DEMO_START - 100 * 0.002)) < 1e-9);
});

test("a state sent back by a browser is cleaned, not trusted", () => {
  assert.equal(cleanDemo({ v: 1, cash: -5, orders: [], fills: [], log: [] }), null);
  assert.equal(cleanDemo({ v: 2 }), null);
  const c = cleanDemo({ v: 1, cash: 10, units: { SPY: 1, bad: 3, NVDA: -1 }, orders: [], fills: [], log: [], last_run: null });
  assert.deepEqual(c?.units, { SPY: 1 });
});
