import assert from "node:assert/strict";
import { test } from "node:test";
import { alertHit, channelVault, cleanAlert, vaultChannel } from "../lib/alert-rules";
import { deviceDetail, pushEndpoint } from "../lib/push-shared";
import { csvCell, safeError, webLink } from "../lib/safe";

test("a public error never carries the address it called", () => {
  const e = new Error("HTTP request failed for https://robinhood-mainnet.g.alchemy.com/v2/SECRETKEY123 now\nURL: https://robinhood-mainnet.g.alchemy.com/v2/SECRETKEY123\nRequest body: {}");
  assert.ok(!/SECRETKEY|alchemy/.test(safeError(e)));
  assert.equal(safeError(new Error("Execution reverted.\nmore")), "Execution reverted.");
  assert.ok(!safeError("bad key sk-ant-REDACTED").includes("abcdefghijkl"));
});

test("only web links are kept as sources", () => {
  assert.equal(webLink("https://example.com/a"), true);
  assert.equal(webLink("javascript:alert(1)"), false);
  assert.equal(webLink("data:text/html,x"), false);
});

test("a spreadsheet cell never starts a formula, numbers stay numbers", () => {
  assert.equal(csvCell("=HYPERLINK(1)"), `"'=HYPERLINK(1)"`);
  assert.equal(csvCell(-4.2), `"-4.2"`);
  assert.equal(csvCell('say "hi"'), `"say ""hi"""`);
});

test("push goes only to the browsers' own services", () => {
  assert.ok(pushEndpoint("https://fcm.googleapis.com/fcm/send/abc:def"));
  assert.ok(pushEndpoint("https://web.push.apple.com/QABC"));
  assert.ok(pushEndpoint("https://updates.push.services.mozilla.com/wpush/v2/abc"));
  for (const bad of ["http://fcm.googleapis.com/x", "https://fcm.googleapis.com.evil.io/x", "https://169.254.169.254/latest", "https://localhost/x", "https://user@fcm.googleapis.com/x", "https://fcm.googleapis.com:8443/x", "https://evilpush.apple.com.io/x", 5, null]) assert.equal(pushEndpoint(bad), null, String(bad));
  assert.match(deviceDetail("https://fcm.googleapis.com/x"), /^Device [0-9a-f]{16}$/);
});

test("an alert from the app is checked before it is stored", () => {
  const s = ["NVDA", "SPY"];
  assert.deepEqual(cleanAlert({ symbol: "NVDA", kind: "below", value: 120.004, extra: 1 }, s), { symbol: "NVDA", kind: "below", value: 120 });
  for (const bad of [null, {}, { symbol: "DOGE", kind: "below", value: 1 }, { symbol: "NVDA", kind: "sideways", value: 1 }, { symbol: "NVDA", kind: "below", value: "120" }, { symbol: "NVDA", kind: "drop", value: 80 }, { symbol: "NVDA", kind: "above", value: NaN }]) assert.equal(typeof cleanAlert(bad, s), "string", JSON.stringify(bad));
  assert.equal(channelVault(vaultChannel("0xABC")), "0xabc");
  assert.equal(channelVault("123456"), null);
  assert.equal(alertHit({ symbol: "NVDA", kind: "below", value: 120 }, { symbol: "NVDA", price: 119.9, vsDayAvg: null }), true);
});
