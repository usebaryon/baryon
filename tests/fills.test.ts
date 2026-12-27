import { test } from "node:test";
import assert from "node:assert/strict";
import { costBasis, gain, orderResult, type Fill } from "../components/app/fills";

const f = (side: "buy" | "sell", units: number, usd: number, symbol = "NVDA"): Fill => ({ id: Math.random().toString(), order_id: null, agent: "trader", tx: null, at: "2026-01-01T00:00:00Z", symbol, side, units, usd, fee: 0, price: usd / units });

test("average cost over buys, fee included in what was paid", () => {
  const b = costBasis([f("buy", 1, 100), f("buy", 1, 120)]).get("NVDA")!;
  assert.equal(b.units, 2);
  assert.equal(b.cost, 220);
});

test("a sale takes shares out at the average cost", () => {
  const b = costBasis([f("buy", 2, 200), f("buy", 2, 300), f("sell", 1, 999)]).get("NVDA")!;
  assert.equal(b.units, 3);
  assert.equal(b.cost, 375);
});

test("selling more than was bought never goes negative", () => {
  const b = costBasis([f("buy", 1, 100), f("sell", 5, 600)]).get("NVDA")!;
  assert.equal(b.units, 0);
  assert.equal(b.cost, 0);
});

test("gain counts only shares the agents bought", () => {
  const b = { units: 2, cost: 200 };
  const g = gain(b, 3, 110)!;
  assert.equal(g.units, 2);
  assert.equal(g.usd, 20);
  assert.equal(g.pct, 10);
  assert.equal(g.partial, true);
  assert.equal(gain(b, 0, 110), null);
  assert.equal(gain(b, 1, null), null);
});

test("an order's buys are valued at today's price against what they cost", () => {
  const r = orderResult([f("buy", 1, 100), f("buy", 1, 100)], 110)!;
  assert.equal(r.side, "buy");
  assert.equal(r.units, 2);
  assert.equal(r.worth, 220);
  assert.equal(r.usd, 20);
  assert.equal(r.pct, 10);
});

test("an order's sales count as ahead when the price fell after selling", () => {
  const r = orderResult([f("sell", 2, 240)], 100)!;
  assert.equal(r.side, "sell");
  assert.equal(r.usd, 40);
  assert.equal(Math.round(r.pct), 20);
});

test("no result without fills or without a price", () => {
  assert.equal(orderResult([], 100), null);
  assert.equal(orderResult([f("buy", 1, 100)], null), null);
  assert.equal(orderResult([f("buy", 1, 100)], 0), null);
});
