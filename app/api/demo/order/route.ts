import { quickParse } from "@/lib/agents/quickparse";
import { parseOrder, toOrder, type ParsedOrder } from "@/lib/agents/trader";
import { clientIp, rateLimited } from "@/lib/auth";
import { AgentRefused, hasClaude } from "@/lib/claude";
import type { DemoOrder } from "@/lib/demo";

/**
 * The practice vault's orders are read by the same Trader as a real vault's, with no wallet and
 * nothing saved here: the order goes back to the browser, which keeps it. Up to five at once, all or none.
 */
export async function POST(req: Request) {
  const body = await req.json().catch(() => null);
  const texts: string[] = Array.isArray(body?.texts) ? body.texts.filter((t: unknown) => typeof t === "string").map((t: string) => t.trim()) : [];
  if (!texts.length || texts.length > 5 || texts.some((t) => t.length < 6 || t.length > 400)) return Response.json({ error: "Write the order in 6 to 400 characters." }, { status: 400 });

  const ip = clientIp(req);
  if (await rateLimited(`demo-order:${ip}`, 40, 3_600_000)) return Response.json({ error: "Too many practice orders this hour. Try again later." }, { status: 429 });

  const orders: (DemoOrder & { restatement: string })[] = [];
  for (const text of texts) {
    let parsed: ParsedOrder | null = quickParse(text);
    if (!parsed) {
      if (!hasClaude()) return Response.json({ error: 'Write it like "Buy $50 of NVDA when it is 4% under its day average" or "Buy $25 of SPY every week".' }, { status: 422 });
      // the model only reads the words; a tighter limit, since it costs more than the quick reader
      if ((await rateLimited(`demo-model:${ip}`, 10, 3_600_000)) || (await rateLimited("demo-model:all", 500, 86_400_000))) return Response.json({ error: "Too many free-form practice orders for now. Use the wording of a template." }, { status: 429 });
      try {
        parsed = await parseOrder(text);
      } catch (e) {
        return Response.json({ error: e instanceof AgentRefused ? e.message : "The Trader could not read that order. Try different words." }, { status: 502 });
      }
    }
    const o = toOrder(parsed, "practice", text);
    if (typeof o === "string") return Response.json({ error: texts.length > 1 ? `"${text}": ${o}` : o }, { status: 422 });
    orders.push({
      id: o.id,
      kind: o.kind,
      text: o.text,
      restatement: parsed.restatement,
      symbol: o.symbol,
      side: o.side,
      amount_usd: o.amount_usd,
      trigger: o.trigger,
      every_hours: o.every_hours,
      cooldown_hours: o.cooldown_hours,
      next_at: o.next_at,
      last_fired_at: null,
      sell_all: o.sell_all,
      targets: o.targets ?? null,
      band_pct: o.band_pct ?? null,
      created_at: o.created_at,
    });
  }
  return Response.json({ orders });
}
