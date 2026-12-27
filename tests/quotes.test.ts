import assert from "node:assert/strict";
import { test } from "node:test";
import { changedQuotes, mergeQuotes, worth, type Quote } from "../lib/quotes";

const q = (symbol: string, price: number, vsDayAvg: number | null = 0.01, avg30m = 100): Quote => ({ symbol, name: symbol, price, avg30m, vsDayAvg });

test("the first message carries every price, later ones only what changed", () => {
  const a = [q("NVDA", 100), q("SPY", 500)];
  assert.deepEqual(changedQuotes(null, a), a);
  assert.deepEqual(changedQuotes(a, [q("NVDA", 100), q("SPY", 500.01)]), [q("SPY", 500.01)]);
  assert.deepEqual(changedQuotes(a, a), []);
});

test("a creeping average is sent once it has moved visibly", () => {
  const a = [q("NVDA", 100)];
  assert.equal(changedQuotes(a, [q("NVDA", 100, 0.01005, 100.001)]).length, 0);
  assert.equal(changedQuotes(a, [q("NVDA", 100, 0.0104)]).length, 1);
  assert.equal(changedQuotes(a, [q("NVDA", 100, null)]).length, 1);
});

test("a pool that did not answer keeps its last price", () => {
  const a = [q("NVDA", 100), q("SPY", 500)];
  const next = mergeQuotes(a, changedQuotes(a, [q("NVDA", 0), q("SPY", 501)]));
  assert.deepEqual(next.map((x) => [x.symbol, x.price]), [["NVDA", 100], ["SPY", 501]]);
});

test("a holding is worth its live price, or its last worth without one", () => {
  assert.equal(worth({ name: "NVDA", units: 2, usd: 150 }, [q("NVDA", 100)]), 200);
  assert.equal(worth({ name: "NVDA", units: 2, usd: 150 }, null), 150);
  assert.equal(worth({ name: "USDG", units: 5, usd: 5 }, [q("NVDA", 100)]), 5);
});
