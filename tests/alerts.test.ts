import { test } from "node:test";
import assert from "node:assert/strict";
import { alertHit, describeAlert, parseAlert } from "../lib/alert-rules";

const SYMS = ["NVDA", "SPY", "TSLA"];

test("reads the four alert shapes", () => {
  assert.deepEqual(parseAlert(["nvda", "below", "120"], SYMS), { symbol: "NVDA", kind: "below", value: 120 });
  assert.deepEqual(parseAlert(["$SPY", "over", "$700"], SYMS), { symbol: "SPY", kind: "above", value: 700 });
  assert.deepEqual(parseAlert(["TSLA", "drop", "5%"], SYMS), { symbol: "TSLA", kind: "drop", value: 5 });
  assert.deepEqual(parseAlert(["TSLA", "rises", "4"], SYMS), { symbol: "TSLA", kind: "rise", value: 4 });
});

test("says what is wrong instead of guessing", () => {
  assert.equal(typeof parseAlert([], SYMS), "string");
  assert.match(parseAlert(["XYZ", "below", "1"], SYMS) as string, /tickers/);
  assert.match(parseAlert(["NVDA", "near", "1"], SYMS) as string, /below, above/);
  assert.match(parseAlert(["NVDA", "below"], SYMS) as string, /dollars/);
  assert.match(parseAlert(["NVDA", "drop", "80"], SYMS) as string, /50%/);
});

test("fires on the right side of the level", () => {
  const q = { symbol: "NVDA", price: 118, vsDayAvg: -0.06 };
  assert.equal(alertHit({ symbol: "NVDA", kind: "below", value: 120 }, q), true);
  assert.equal(alertHit({ symbol: "NVDA", kind: "above", value: 120 }, q), false);
  assert.equal(alertHit({ symbol: "NVDA", kind: "drop", value: 5 }, q), true);
  assert.equal(alertHit({ symbol: "NVDA", kind: "drop", value: 7 }, q), false);
  assert.equal(alertHit({ symbol: "NVDA", kind: "rise", value: 1 }, { ...q, vsDayAvg: null }), false);
  assert.equal(alertHit({ symbol: "NVDA", kind: "below", value: 120 }, { ...q, price: 0 }), false);
  assert.equal(describeAlert({ symbol: "TSLA", kind: "drop", value: 5 }), "TSLA 5% under its 24-hour average");
});
