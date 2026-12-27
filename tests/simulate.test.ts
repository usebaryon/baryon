import { test } from "node:test";
import assert from "node:assert/strict";
import { simulate, type SimOrder } from "../lib/simulate";

const H = 3_600_000;
// 48 hours: 100 for a day, then 90 for a day
const points = Array.from({ length: 48 }, (_, i) => ({ t: i * H, price: i < 24 ? 100 : 90, avg24: i >= 23 ? (i < 24 ? 100 : 100 - ((i - 23) / 24) * 10) : null }));
const base: SimOrder = { kind: "rule", side: "buy", amount_usd: 100, sell_all: false, trigger: null, every_hours: 0, cooldown_hours: 24 };

test("a dip rule fills once per cooldown, fee included", () => {
  const r = simulate({ ...base, trigger: { kind: "price_below", value: 95 } }, points);
  assert.ok(r.ok);
  assert.equal(r.fills.length, 1);
  assert.equal(r.fills[0].t, 24 * H);
  assert.equal(r.usd, 100);
  assert.ok(Math.abs(r.units - 99.8 / 90) < 1e-9);
  assert.ok(Math.abs(r.result - (r.units * 90 - 100)) < 1e-9);
});

test("a schedule buys every period from the start", () => {
  const r = simulate({ ...base, kind: "dca", every_hours: 12 }, points);
  assert.ok(r.ok);
  assert.deepEqual(r.fills.map((f) => f.t / H), [0, 12, 24, 36]);
});

test("stop-loss measured from the first price when there is no agent buy", () => {
  const r = simulate({ ...base, side: "sell", sell_all: true, trigger: { kind: "below_cost", value: 5 } }, points);
  assert.ok(r.ok);
  assert.equal(r.basis, "start");
  assert.equal(r.fills.length, 1);
  assert.equal(r.fills[0].price, 90);
  const paid = simulate({ ...base, side: "sell", sell_all: true, trigger: { kind: "below_cost", value: 5 } }, points, { cost: 80 });
  assert.ok(paid.ok && paid.fills.length === 0 && paid.basis === "paid");
});

test("a target mix is not run over the past", () => {
  assert.equal(simulate({ ...base, kind: "rebalance" }, points).ok, false);
});
