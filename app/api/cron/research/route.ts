import { runResearcher } from "@/lib/agents/researcher";
import { cronAllowed } from "@/lib/auth";
import { hasClaude } from "@/lib/claude";
import { safeError } from "@/lib/safe";
import { addCouncil, addRun, newId } from "@/lib/store";

export const maxDuration = 300;

/** Daily, before the US open: the Researcher writes the brief. */
export async function GET(req: Request) {
  if (!cronAllowed(req)) return new Response("Unauthorized", { status: 401 });
  const started = Date.now();
  const record = (ok: boolean, report: { [k: string]: number | string | null }) =>
    addRun({ id: newId(), kind: "research", at: new Date(started).toISOString(), ms: Date.now() - started, ok, report }).catch(() => {});
  if (!hasClaude()) {
    await record(false, { skipped: "no model key" });
    return Response.json({ skipped: "no model key" });
  }
  try {
    const { brief, usage } = await runResearcher();
    await record(true, { brief: brief.id, notes: brief.notes.length, ...usage });
    return Response.json({ brief: brief.id, headline: brief.headline });
  } catch (e) {
    console.error("research run:", e);
    const msg = safeError(e);
    await addCouncil({ vault: null, agent: "researcher", kind: "error", text: `Brief failed: ${msg}`, tx: null });
    await record(false, { error: msg });
    return Response.json({ error: msg }, { status: 500 });
  }
}
