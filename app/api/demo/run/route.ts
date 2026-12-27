import { clientIp, rateLimited } from "@/lib/auth";
import { cleanDemo, runDemo } from "@/lib/demo";
import { getQuotes } from "@/lib/prices";
import type { RuleStance } from "@/lib/rules";
import { latestBrief } from "@/lib/store";

/**
 * One desk run over a practice vault, at live pool prices and with today's Researcher stances.
 * The state comes from the browser and goes straight back; nothing is stored and nothing touches the chain.
 */
export async function POST(req: Request) {
  const body = await req.json().catch(() => null);
  const state = cleanDemo(body?.state);
  if (!state) return Response.json({ error: "That practice vault could not be read. Reset it to start again." }, { status: 400 });
  if (await rateLimited(`demo-run:${clientIp(req)}`, 120, 3_600_000)) return Response.json({ error: "Too many runs this hour. Try again later." }, { status: 429 });

  const [quotes, brief] = await Promise.all([getQuotes().catch(() => null), latestBrief().catch(() => null)]);
  if (!quotes?.length) return Response.json({ error: "Robinhood Chain did not answer. Try again in a minute." }, { status: 502 });
  const today = new Date().toISOString().slice(0, 10);
  const notes = new Map<string, RuleStance>(brief?.id === today ? brief.notes.map((n) => [n.symbol, n.stance] as [string, RuleStance]) : []);
  try {
    return Response.json({ ...runDemo(state, quotes, notes, Date.now()), quotes });
  } catch {
    // an order edited by hand in the browser's storage
    return Response.json({ error: "That practice vault could not be read. Reset it to start again." }, { status: 400 });
  }
}
