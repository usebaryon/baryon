import { test } from "node:test";
import assert from "node:assert/strict";
import { quickParse } from "../lib/agents/quickparse";
import { presets } from "../lib/presets";

const ALL = ["NVDA", "SPY", "QQQ", "TSLA", "AAPL", "META"];

test("every preset line is read by the local parser", () => {
  for (const allowed of [ALL, ["SPY"], ["QQQ", "TSLA"], ["AAPL", "META", "MSFT"]]) {
    for (const p of presets(allowed, 40)) {
      for (const t of p.texts) assert.ok(quickParse(t), `${p.id}: ${t}`);
    }
  }
});

test("presets use only opened stocks and stay inside the per-trade limit", () => {
  const list = presets(["SPY", "NVDA"], 30);
  assert.deepEqual(list.map((p) => p.id), ["steady", "growth"]);
  for (const p of list) {
    for (const t of p.texts) {
      for (const sym of t.match(/\b[A-Z]{2,5}\b/g) ?? []) if (sym !== "USDG") assert.ok(["SPY", "NVDA"].includes(sym), t);
      for (const usd of t.match(/\$(\d+)/g) ?? []) assert.ok(Number(usd.slice(1)) <= 30, t);
    }
  }
  assert.equal(presets([], 100).length, 0);
});
