/**
 * How often the desk walks the orders. Keep in step with the /api/cron/desk schedule in vercel.json.
 * The app uses it to say when the next check is due.
 */
export const DESK_EVERY_MIN = 15;

/** The next UTC time the desk cron fires after `now`. */
export function nextDeskRun(now: number) {
  const step = DESK_EVERY_MIN * 60_000;
  return Math.floor(now / step) * step + step;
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
