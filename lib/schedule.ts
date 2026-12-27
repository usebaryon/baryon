/**
 * How often the desk walks the orders. Keep in step with the /api/cron/desk schedule in vercel.json.
 * The app uses it to say when the next check is due.
 */
export const DESK_EVERY_MIN = 15;

/**
 * How long after its slot a run may start. Vercel picks a moment inside this window: always 15 minutes
 * on the Hobby plan, 1 minute by default on Pro.
 */
export const DESK_WINDOW_MIN = 15;

/** The latest the next desk run starts: the end of the next slot's window, since this slot's run may be done already. */
export function deskDueBy(now: number) {
  const step = DESK_EVERY_MIN * 60_000;
  return Math.floor(now / step) * step + step + DESK_WINDOW_MIN * 60_000;
}

/**
 * The UTC day a scheduled run belongs to. The 23:45 run can start after midnight, so the slot Vercel
 * names in the request counts, not the clock. Anything missing or far off falls back to the clock.
 */
export function runDay(scheduledAt: string | null, now: number) {
  const t = scheduledAt ? Date.parse(scheduledAt) : NaN;
  const near = t <= now + 60_000 && now - t < 3_600_000;
  return new Date(near ? t : now).toISOString().slice(0, 10);
}

/** The Researcher's cron: weekdays at 12:30 UTC. Keep in step with /api/cron/research in vercel.json. */
export const RESEARCH_AT = { hour: 12, minute: 30 } as const;

/** The next weekday 12:30 UTC after `now`. */
export function nextResearchRun(now: number) {
  const d = new Date(now);
  d.setUTCHours(RESEARCH_AT.hour, RESEARCH_AT.minute, 0, 0);
  while (d.getTime() <= now || d.getUTCDay() === 0 || d.getUTCDay() === 6) d.setUTCDate(d.getUTCDate() + 1);
  return d.getTime();
}
