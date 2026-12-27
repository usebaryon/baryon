import assert from "node:assert/strict";
import { test } from "node:test";
import { pickSources } from "../lib/sources";

const result = (...pages: [string, string][]) => ({ type: "web_search_tool_result", tool_use_id: "t", content: pages.map(([url, title]) => ({ type: "web_search_result", url, title, encrypted_content: "", page_age: null })) });
const blocks = (...b: unknown[]) => b as Parameters<typeof pickSources>[0];

test("a page the notes name is a source, one they do not name is not", () => {
  const b = blocks(result(["https://a.com/nvda", "NVDA up"], ["https://b.com/other", "Other"]));
  assert.deepEqual(pickSources(b, "NVDA rose 2% (https://a.com/nvda)."), [{ url: "https://a.com/nvda", title: "NVDA up" }]);
});

test("an address the search never returned is dropped", () => {
  assert.deepEqual(pickSources(blocks(result(["https://a.com/1", "A"])), "See https://made-up.com/x."), []);
});

test("cited pages count, a failed search does not break it, and the list is capped", () => {
  const cited = { type: "text", text: "x", citations: [{ type: "web_search_result_location", url: "https://c.com/1", title: "C", cited_text: "", encrypted_index: "" }] };
  const failed = { type: "web_search_tool_result", tool_use_id: "t", content: { type: "web_search_tool_result_error", error_code: "max_uses_exceeded" } };
  assert.deepEqual(pickSources(blocks(failed, cited), ""), [{ url: "https://c.com/1", title: "C" }]);
  const many = Array.from({ length: 20 }, (_, i) => [`https://d.com/${i}`, `${i}`] as [string, string]);
  assert.equal(pickSources(blocks(result(...many)), many.map(([u]) => u).join(" ")).length, 12);
});
