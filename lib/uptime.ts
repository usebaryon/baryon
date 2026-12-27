/**
 * Desk uptime, the pure part: how many of the runs that should have happened did, cleanly.
 * A run that never came counts against the day just like one that failed.
 */
export type RunDay = {
  id: string; // `${kind}:${day}`
  kind: "desk" | "research";
  day: string; // YYYY-MM-DD, UTC
  runs: number;
  ok: number;
  filled: number;
  first_at: string;
};

export type UptimeDay = { day: string; expected: number; runs: number; ok: number; filled: number; share: number | null };
export type Uptime = { days: UptimeDay[]; share: number | null; expected: number; ok: number; since: string | null };

const DAY = 86_400_000;
const iso = (t: number) => new Date(t).toISOString().slice(0, 10);

/** The last `count` UTC days, oldest first. Days before the desk first ran have no share: nothing was due then. */
export function uptime(rows: RunDay[], now: number, everyMin: number, graceMin = everyMin, count = 30): Uptime {
  const byDay = new Map(rows.map((r) => [r.day, r]));
  const since = rows.length ? rows.map((r) => r.first_at).sort()[0] : null;
  const start = since ? Date.parse(since) : Infinity;
  const every = everyMin * 60_000;
  const today = Math.floor(now / DAY) * DAY;
  const days: UptimeDay[] = [];
  for (let i = count - 1; i >= 0; i--) {
    const from = today - i * DAY;
    const r = byDay.get(iso(from));
    const runs = r?.runs ?? 0;
    const ok = r?.ok ?? 0;
    // the slots due inside this day, from the first run ever to now; a slot is given its grace before it counts
    const a = Math.max(from, Math.floor(start / every) * every);
    const b = Math.min(from + DAY, now - graceMin * 60_000);
    const due = start === Infinity || a >= from + DAY ? 0 : Math.max(0, Math.ceil((b - a) / every));
    const expected = Math.max(due, runs);
    days.push({ day: iso(from), expected, runs, ok, filled: r?.filled ?? 0, share: expected ? ok / expected : null });
  }
  const expected = days.reduce((s, d) => s + d.expected, 0);
  const ok = days.reduce((s, d) => s + d.ok, 0);
  return { days, expected, ok, share: expected ? ok / expected : null, since };
}

/** 100% only when every run was clean; anything less never rounds up to it. */
export function pct(share: number): string {
  if (share >= 1) return "100%";
  return `${(Math.floor(share * 1000) / 10).toFixed(1)}%`;
}
