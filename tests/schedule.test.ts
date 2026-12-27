import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { DESK_EVERY_MIN, DESK_WINDOW_MIN, RESEARCH_AT, deskDueBy, runDay } from "../lib/schedule";
import { uptime, type RunDay } from "../lib/uptime";

const at = (s: string) => Date.parse(s);

test("the next check is promised no earlier than the platform can keep it", () => {
  assert.equal(deskDueBy(at("2026-12-27T10:00:00Z")), at("2026-12-27T10:30:00Z"));
  assert.equal(deskDueBy(at("2026-12-27T10:14:59Z")), at("2026-12-27T10:30:00Z"));
});

test("a 23:45 run that starts after midnight counts toward its own day", () => {
  const now = at("2026-12-28T00:03:00Z");
  assert.equal(runDay("2026-12-27T23:45:00.000Z", now), "2026-12-27");
  assert.equal(runDay(null, now), "2026-12-28");
  assert.equal(runDay("not a date", now), "2026-12-28");
  assert.equal(runDay("2026-12-01T00:00:00Z", now), "2026-12-28");
});

test("a run still inside its window is not counted as missed", () => {
  const row: RunDay = { id: "desk:2026-12-27", kind: "desk", day: "2026-12-27", runs: 4, ok: 4, filled: 0, first_at: "2026-12-27T00:02:00.000Z" };
  // slots 00:00 to 00:45 ran; the 01:00 one may start as late as 01:15
  assert.equal(uptime([row], at("2026-12-27T01:16:00Z"), DESK_EVERY_MIN, DESK_WINDOW_MIN + 5).share, 1);
  assert.equal(uptime([row], at("2026-12-27T01:21:00Z"), DESK_EVERY_MIN, DESK_WINDOW_MIN + 5).expected, 5);
});

test("vercel.json runs what the site says it runs", () => {
  const { schedules, crons } = JSON.parse(readFileSync("vercel.json", "utf8"));
  assert.equal(crons, undefined);
  assert.deepEqual(schedules.desk, { schedule: `*/${DESK_EVERY_MIN} * * * *`, path: "/api/cron/desk", requestMethod: "GET" });
  assert.deepEqual(schedules.research, { schedule: `${RESEARCH_AT.minute} ${RESEARCH_AT.hour} * * 1-5`, path: "/api/cron/research", requestMethod: "GET" });
});
