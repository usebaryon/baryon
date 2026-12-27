import { test } from "node:test";
import assert from "node:assert/strict";
import { checkRule, nextUtcMidnight, until } from "../lib/rules";

const q = (price: number, vsDayAvg: number | null = 0) => ({ price, vsDayAvg });

test("price_below fires only under the level", () => {
  assert.equal(checkRule({ kind: "price_below", value: 100 }, "NVDA", q(99.99), null).met, true);
  assert.equal(checkRule({ kind: "price_below", value: 100 }, "NVDA", q(100), null).met, false);
  assert.equal(checkRule({ kind: "price_below", value: 100 }, "NVDA", q(0), null).met, false, "a zero price is a missing price, never a fill");
});

test("price_above fires only over the level", () => {
  assert.equal(checkRule({ kind: "price_above", value: 100 }, "NVDA", q(100.01), null).met, true);
  assert.equal(checkRule({ kind: "price_above", value: 100 }, "NVDA", q(100), null).met, false);
});

test("drop and rise compare against the 24-hour average in percent", () => {
  assert.equal(checkRule({ kind: "drop_from_avg", value: 4 }, "QQQ", q(96, -0.04), null).met, true);
  assert.equal(checkRule({ kind: "drop_from_avg", value: 4 }, "QQQ", q(97, -0.039), null).met, false);
  assert.equal(checkRule({ kind: "rise_from_avg", value: 3 }, "QQQ", q(103, 0.03), null).met, true);
  assert.equal(checkRule({ kind: "drop_from_avg", value: 4 }, "QQQ", q(96, null), null).met, false, "no average, no fill");
});

test("stance rules need today's note to match", () => {
  assert.equal(checkRule({ kind: "stance", value: "accumulate" }, "SPY", q(500), { stance: "accumulate", reason: "x" }).met, true);
  assert.equal(checkRule({ kind: "stance", value: "accumulate" }, "SPY", q(500), { stance: "hold", reason: "x" }).met, false);
  assert.equal(checkRule({ kind: "stance", value: "accumulate" }, "SPY", q(500), null).met, false);
});

test("progress runs from 0 toward 1 and never past it", () => {
  const r = checkRule({ kind: "price_below", value: 90 }, "NVDA", q(100), null);
  assert.equal(r.met, false);
  if (!r.met) assert.ok(r.progress !== null && r.progress > 0.89 && r.progress <= 1);
  const d = checkRule({ kind: "drop_from_avg", value: 4 }, "NVDA", q(100, 0.02), null);
  if (!d.met) assert.equal(d.progress, 0, "above the average is no progress toward a drop");
});

test("time helpers", () => {
  const now = Date.UTC(2026, 0, 1, 19, 30);
  assert.equal(nextUtcMidnight(now), Date.UTC(2026, 0, 2));
  assert.equal(until(now + (4 * 3600 + 30 * 60) * 1000, now), "4h 30m");
  assert.equal(until(now + 2 * 86_400_000 + 3_600_000, now), "2d 1h");
  assert.equal(until(now + 30_000, now), "a minute");
});
