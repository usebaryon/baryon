import { test } from "node:test";
import assert from "node:assert/strict";
import { quickParse } from "../lib/agents/quickparse";

test("repeating buys", () => {
  const p = quickParse("buy $50 of SPY every week")!;
  assert.equal(p.kind, "dca");
  assert.equal(p.symbol, "SPY");
  assert.equal(p.amount_usd, 50);
  assert.equal(p.every_hours, 168);
  assert.equal(p.restatement, "Buy $50 of SPY every week.");
  assert.equal(quickParse("$25 of QQQ daily")!.every_hours, 24);
});

test("price levels and moves", () => {
  const a = quickParse("Buy $100 of NVDA when it is under $120")!;
  assert.equal(a.trigger_kind, "price_below");
  assert.equal(a.trigger_value, 120);
  const b = quickParse("buy $50 of NVDA when it is 4% under its day average")!;
  assert.equal(b.trigger_kind, "drop_from_avg");
  assert.equal(b.trigger_value, 4);
  const c = quickParse("sell $30 of TSLA when it jumps 5%")!;
  assert.equal(c.side, "sell");
  assert.equal(c.trigger_kind, "rise_from_avg");
});

test("researcher stance", () => {
  const p = quickParse("Buy $100 of QQQ whenever the Researcher says accumulate")!;
  assert.equal(p.trigger_kind, "stance");
  assert.equal(p.trigger_stance, "accumulate");
});

test("a sale on a schedule is not a repeating buy", () => {
  assert.equal(quickParse("sell $20 of SPY every week"), null);
});

test("unknown stocks and free text go to the model", () => {
  assert.equal(quickParse("buy $50 of DOGE every week"), null);
  assert.equal(quickParse("make me rich"), null);
});
