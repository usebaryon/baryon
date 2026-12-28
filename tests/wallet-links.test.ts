import assert from "node:assert/strict";
import { test } from "node:test";
import { connectProblem, trustLink } from "../lib/wallet-links";

test("the Trust Wallet link carries the whole page address", () => {
  const u = new URL(trustLink("https://example.com/app?vault=0x1&x=2"));
  assert.equal(u.origin + u.pathname, "https://link.trustwallet.com/open_url");
  assert.equal(u.searchParams.get("url"), "https://example.com/app?vault=0x1&x=2");
});

test("closing the wallet request is not reported, real problems are, in plain words", () => {
  assert.equal(connectProblem({ code: 4001, message: "x" }), null);
  assert.equal(connectProblem({ name: "UserRejectedRequestError", message: "User rejected the request." }), null);
  assert.equal(connectProblem(null), null);
  assert.match(connectProblem({ name: "ProviderNotFoundError", message: "Provider not found." })!, /No wallet answered/);
  assert.match(connectProblem({ code: -32002, message: "" })!, /already has a request/);
  assert.match(connectProblem(new Error("SECRET internal detail"))!, /^The wallet did not connect/);
});
