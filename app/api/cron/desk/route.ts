import { executorAccount, runDesk } from "@/lib/agents/desk";
import { checkAlerts } from "@/lib/alerts";
import { cronAllowed } from "@/lib/auth";
import { safeError } from "@/lib/safe";
import { runDay } from "@/lib/schedule";
import { addRun, newId, releaseLock, takeLock } from "@/lib/store";

export const maxDuration = 300;

/** Every 15 minutes: the Trader checks rules, the Saver runs due buys, and price alerts are checked. */
export async function GET(req: Request) {
  if (!cronAllowed(req)) return new Response("Unauthorized", { status: 401 });
  // One desk at a time: a second call while one is trading would look at the same orders again.
  // A run is cut off at 5 minutes, so a lock older than 6 belongs to one that died.
  if (!(await takeLock("desk", 360_000))) return Response.json({ busy: true }, { status: 409 });
  try {
    return await run(req.headers.get("ce-vssscheduledat"));
  } finally {
    await releaseLock("desk").catch(() => {});
  }
}

async function run(scheduledAt: string | null) {
  const started = Date.now();
  let ok = true;
  let report: { [k: string]: number | string | null } = {};
  try {
    report = { ...(await runDesk()), executor: executorAccount() ? 1 : 0 };
  } catch (e) {
    ok = false;
    console.error("desk run:", e);
    report = { error: safeError(e) };
  }
  const alerts = await checkAlerts().catch(() => ({ active: 0, fired: 0 }));
  report.alerts = alerts.fired;
  await addRun({ id: newId(), kind: "desk", at: new Date(started).toISOString(), ms: Date.now() - started, ok, report }, runDay(scheduledAt, started)).catch(() => {});
  return Response.json(report, { status: ok ? 200 : 500 });
}
