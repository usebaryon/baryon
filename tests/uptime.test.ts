import assert from "node:assert/strict";
import { test } from "node:test";
import { pct, uptime, type RunDay } from "../lib/uptime";

const row = (day: string, runs: number, ok: number, first_at = `${day}T00:00:00.000Z`): RunDay => ({ id: `desk:${day}`, kind: "desk", day, runs, ok, filled: 0, first_at });

test("no runs yet means no percentage, not 0% or 100%", () => {
  const u = uptime([], Date.parse("2026-12-27T10:00:00Z"), 15);
  assert.equal(u.share, null);
  assert.equal(u.days.length, 30);
  assert.ok(u.days.every((d) => d.share === null));
});

test("a missed run counts against the day, days before the first run do not", () => {
  const u = uptime([row("2026-12-25", 48, 48, "2026-12-25T12:00:00.000Z"), row("2026-12-26", 90, 88)], Date.parse("2026-12-27T00:10:00Z"), 15);
  const by = Object.fromEntries(u.days.map((d) => [d.day, d]));
  assert.equal(by["2026-12-24"].share, null);
  assert.equal(by["2026-12-25"].expected, 48);
  assert.equal(by["2026-12-25"].share, 1);
  assert.equal(by["2026-12-26"].expected, 96);
  assert.equal(by["2026-12-26"].ok, 88);
  assert.equal(by["2026-12-27"].share, null);
});

test("a whole day of silence is 0%", () => {
  const u = uptime([row("2026-12-24", 96, 96)], Date.parse("2026-12-26T12:00:00Z"), 15);
  const d = u.days.find((x) => x.day === "2026-12-25")!;
  assert.equal(d.expected, 96);
  assert.equal(d.share, 0);
});

test("the percentage never rounds up to 100", () => {
  assert.equal(pct(1), "100%");
  assert.equal(pct(0.9999), "99.9%");
});
