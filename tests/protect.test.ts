import { test } from "node:test";
import assert from "node:assert/strict";
import { quickParse } from "../lib/agents/quickparse";
import { averageCost } from "../lib/cost";
import { rebalanceStep, drifts } from "../lib/rebalance";
import { checkRule } from "../lib/rules";

test("stop-loss and take-profit read without a model", () => {
  const s = quickParse("stop-loss 8% on NVDA")!;
  assert.equal(s.kind, "rule");
  assert.equal(s.side, "sell");
  assert.equal(s.sell_all, true);
  assert.equal(s.trigger_kind, "below_cost");
  assert.equal(s.trigger_value, 8);
  assert.equal(s.restatement, "Sell every NVDA share the vault holds when it is 8% under the average price the agents paid, at most once a day.");

  const t = quickParse("take profit 15% on TSLA")!;
  assert.equal(t.trigger_kind, "above_cost");
  assert.equal(t.symbol, "TSLA");

  const a = quickParse("sell $200 of NVDA when it is 20% above what I paid")!;
  assert.equal(a.sell_all, false);
  assert.equal(a.amount_usd, 200);
  assert.equal(a.trigger_kind, "above_cost");

  const b = quickParse("sell all AAPL if it falls 10% below cost")!;
  assert.equal(b.sell_all, true);
  assert.equal(b.trigger_kind, "below_cost");
  assert.equal(b.trigger_value, 10);

  const c = quickParse("sell all SPY when it is under $600")!;
  assert.equal(c.sell_all, true);
  assert.equal(c.trigger_kind, "price_below");
  assert.equal(c.trigger_value, 600);
});

test("plain orders still read as before", () => {
  const p = quickParse("sell $50 of NVDA when it is over $200")!;
  assert.equal(p.sell_all, false);
  assert.equal(p.trigger_kind, "price_above");
  assert.equal(quickParse("buy $50 of NVDA when it drops 4%")!.trigger_kind, "drop_from_avg");
});

test("target allocation", () => {
  const p = quickParse("keep 40% NVDA, 30% SPY, 30% USDG")!;
  assert.equal(p.kind, "rebalance");
  assert.deepEqual(p.targets, [
    { symbol: "NVDA", pct: 40 },
    { symbol: "SPY", pct: 30 },
    { symbol: "USDG", pct: 30 },
  ]);
  assert.equal(p.band_pct, 5);
  const q = quickParse("keep 50% QQQ and 20% AAPL within 3 points, up to $150 a trade")!;
  assert.deepEqual(q.targets.at(-1), { symbol: "USDG", pct: 30 });
  assert.equal(q.band_pct, 3);
  assert.equal(q.amount_usd, 150);
  assert.equal(quickParse("keep 30% USDG"), null);
});

test("average price the agents paid", () => {
  const fills = [
    { symbol: "NVDA", side: "buy" as const, units: 1, usd: 100, at: "2026-12-01T00:00:00Z" },
    { symbol: "NVDA", side: "buy" as const, units: 1, usd: 140, at: "2026-12-02T00:00:00Z" },
    { symbol: "NVDA", side: "sell" as const, units: 1, usd: 150, at: "2026-12-03T00:00:00Z" },
    { symbol: "SPY", side: "buy" as const, units: 2, usd: 1000, at: "2026-12-03T00:00:00Z" },
  ];
  const c = averageCost(fills, "NVDA")!;
  assert.equal(c.units, 1);
  assert.equal(c.avg, 120); // a sale leaves the average as it was
  assert.equal(averageCost(fills, "TSLA"), null);
  assert.equal(averageCost(fills.concat({ symbol: "SPY", side: "sell", units: 2, usd: 1010, at: "2026-12-04T00:00:00Z" }), "SPY"), null);
});

test("stop-loss and take-profit checks", () => {
  const stop = { kind: "below_cost" as const, value: 10 };
  assert.equal(checkRule(stop, "NVDA", { price: 95, vsDayAvg: 0, cost: 100 }, null).met, false);
  assert.equal(checkRule(stop, "NVDA", { price: 89.9, vsDayAvg: 0, cost: 100 }, null).met, true);
  const waiting = checkRule(stop, "NVDA", { price: 95, vsDayAvg: 0, cost: 100 }, null);
  assert.ok(!waiting.met && Math.abs((waiting.progress ?? 0) - 0.5) < 1e-9);
  assert.equal(checkRule(stop, "NVDA", { price: 50, vsDayAvg: 0, cost: null }, null).met, false);
  const take = { kind: "above_cost" as const, value: 20 };
  assert.equal(checkRule(take, "NVDA", { price: 121, vsDayAvg: 0, cost: 100 }, null).met, true);
});

test("rebalancing: one trade at a time, sales first, inside the cap", () => {
  const targets = [
    { symbol: "NVDA", pct: 40 },
    { symbol: "SPY", pct: 30 },
    { symbol: "USDG", pct: 30 },
  ];
  // in band: nothing to do
  assert.equal(rebalanceStep([{ name: "NVDA", usd: 420 }, { name: "SPY", usd: 290 }, { name: "USDG", usd: 290 }], targets, 5, 1000), null);
  // NVDA far over: sell the excess, capped
  const s = rebalanceStep([{ name: "NVDA", usd: 700 }, { name: "SPY", usd: 0 }, { name: "USDG", usd: 300 }], targets, 5, 1000)!;
  assert.equal(s.side, "sell");
  assert.equal(s.symbol, "NVDA");
  assert.equal(Math.round(s.usd), 300);
  assert.equal(rebalanceStep([{ name: "NVDA", usd: 700 }, { name: "USDG", usd: 300 }], targets, 5, 50)!.usd, 50);
  // all cash: buy the most under-weight stock with the USDG above its own target
  const b = rebalanceStep([{ name: "USDG", usd: 1000 }], targets, 5, 1000)!;
  assert.equal(b.side, "buy");
  assert.equal(b.symbol, "NVDA");
  assert.equal(Math.round(b.usd), 400);
  // assets that are not named are left out of the mix
  assert.equal(drifts([{ name: "AAPL", usd: 5000 }, { name: "NVDA", usd: 400 }, { name: "SPY", usd: 300 }, { name: "USDG", usd: 300 }], targets).total, 1000);
});
