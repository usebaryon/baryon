import { test } from "node:test";
import assert from "node:assert/strict";
import { isRight, scoreCalls, trackRecord, type CallMark } from "../lib/record";

const m = (stance: CallMark["stance"], price: number, next: number | null, week: number | null = null, symbol = "NVDA", at = 0): CallMark => ({ symbol, day: "2026-12-01", at, stance, price, next, week });

test("each stance has its own rule", () => {
  assert.equal(isRight("accumulate", 0.01, "day"), true);
  assert.equal(isRight("accumulate", -0.01, "day"), false);
  assert.equal(isRight("trim", -0.004, "day"), true);
  assert.equal(isRight("hold", 0.019, "day"), true);
  assert.equal(isRight("hold", 0.03, "day"), false);
  assert.equal(isRight("hold", 0.04, "week"), true);
  assert.equal(isRight("watch", 0.2, "day"), null);
});

test("calls without a later price or with watch are not scored", () => {
  const s = scoreCalls([m("accumulate", 100, 101), m("watch", 100, 120), m("trim", 100, null)], "day");
  assert.equal(s.length, 1);
});

test("the record tallies stances, stocks and the plain up share", () => {
  const marks = [m("accumulate", 100, 102, 110, "NVDA", 3), m("accumulate", 100, 99, 97, "SPY", 2), m("trim", 100, 98, 104, "NVDA", 1), m("watch", 100, 105, null, "SPY", 0)];
  const day = trackRecord(marks, "day");
  assert.equal(day.overall.scored, 3);
  assert.equal(day.overall.right, 2);
  assert.equal(day.overall.calls, 3); // watch left out of the count
  assert.equal(day.byStance.find((x) => x.stance === "accumulate")!.tally.rate, 0.5);
  assert.equal(day.upShare, 0.5); // 102 and 105 up, 99 and 98 down
  assert.equal(day.latest[0].at, 3);
  const week = trackRecord(marks, "week");
  assert.equal(week.overall.scored, 3);
  assert.equal(week.overall.right, 1); // only the NVDA accumulate rose over the week
});
