import { rateLimited, verifyOwner } from "@/lib/auth";
import { quickParse } from "@/lib/agents/quickparse";
import { parseOrder, toOrder } from "@/lib/agents/trader";
import { AgentRefused, hasClaude } from "@/lib/claude";
import { vaultTier } from "@/lib/holder";
import { addCouncil, getOrder, listOrders, saveOrder } from "@/lib/store";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Pause, resume, remove or rewrite an order. Signed by the vault owner. */
export async function POST(req: Request, ctx: RouteContext<"/api/orders/[id]">) {
  const { id } = await ctx.params;
  if (!UUID.test(id)) return Response.json({ error: "Unknown order." }, { status: 400 });
  const body = await req.json().catch(() => null);
  const action = body?.action;
  if (action !== "pause" && action !== "resume" && action !== "remove" && action !== "edit") {
    return Response.json({ error: "Unknown action." }, { status: 400 });
  }
  const order = await getOrder(id);
  if (!order || order.text.startsWith("[removed]")) return Response.json({ error: "That order no longer exists." }, { status: 404 });

  const text = typeof body?.text === "string" ? body.text.trim() : "";
  if (action === "edit" && (text.length < 6 || text.length > 400)) return Response.json({ error: "Write the order in 6 to 400 characters." }, { status: 400 });

  const auth = await verifyOwner({
    req,
    action: `${action} order`,
    vault: order.vault,
    detail: action === "edit" ? `${id}\n${text}` : id,
    issuedAt: body?.issuedAt,
    signature: body?.signature,
  });
  if (!auth.ok) return Response.json({ error: auth.error }, { status: 403 });

  if (action === "edit") {
    if (await rateLimited(`order:${auth.vault}`, 20, 3_600_000)) return Response.json({ error: "Too many changes this hour. Try again later." }, { status: 429 });
    const quick = quickParse(text);
    if (!quick && !hasClaude()) {
      return Response.json({ error: 'Write it like "Buy $50 of NVDA when it is 4% under its day average" or "Buy $25 of SPY every week".' }, { status: 422 });
    }
    try {
      const parsed = quick ?? (await parseOrder(text));
      const fresh = toOrder(parsed, auth.vault, text);
      if (typeof fresh === "string") return Response.json({ error: fresh }, { status: 422 });
      // the fills already made stay with this order, so it keeps its stock and direction
      if (fresh.symbol !== order.symbol || fresh.side !== order.side) {
        return Response.json({ error: order.kind === "rebalance" || fresh.kind === "rebalance" ? "A target mix stays a target mix. To trade something else, add a new order." : `This order ${order.side === "buy" ? "buys" : "sells"} ${order.symbol}. To trade something else, add a new order.` }, { status: 422 });
      }
      const next = {
        ...order,
        kind: fresh.kind,
        text: fresh.text,
        amount_usd: fresh.amount_usd,
        trigger: fresh.trigger,
        every_hours: fresh.every_hours,
        cooldown_hours: fresh.cooldown_hours,
        sell_all: fresh.sell_all,
        targets: fresh.targets ?? null,
        band_pct: fresh.band_pct ?? null,
        // a new schedule starts from its next period; a rule keeps its cooldown
        next_at: fresh.kind === "dca" ? (order.kind === "dca" && order.next_at ? order.next_at : new Date().toISOString()) : null,
        // a rewritten order is looked at again at the next desk check
        retry_at: null,
      };
      await saveOrder(next);
      await addCouncil({ vault: order.vault, agent: next.kind === "rule" ? "trader" : "saver", kind: "note", text: `Order changed: ${parsed.restatement}`, tx: null, order_id: order.id });
      return Response.json({ order: next, restatement: parsed.restatement });
    } catch (e) {
      const msg = e instanceof AgentRefused ? e.message : "The Trader could not read that order. Try different words.";
      return Response.json({ error: msg }, { status: 502 });
    }
  }

  if (action === "resume" && !order.active) {
    const [{ tier }, current] = await Promise.all([vaultTier(order.vault), listOrders(order.vault)]);
    if (current.filter((o) => o.active).length >= tier.orders) {
      return Response.json({ error: `The ${tier.name} tier runs up to ${tier.orders} active orders per vault. Pause or remove one first.` }, { status: 409 });
    }
  }

  // A removed order is kept, switched off, so the desk log still makes sense.
  const next = { ...order, active: action === "resume", text: action === "remove" ? `[removed] ${order.text}` : order.text };
  if (order.kind === "dca" && action === "resume") next.next_at = new Date().toISOString();
  if (action === "resume") next.retry_at = null;
  await saveOrder(next);
  return Response.json({ order: next });
}
