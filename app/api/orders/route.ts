import { isAddress } from "viem";
import { quickParse } from "@/lib/agents/quickparse";
import { parseOrder, toOrder } from "@/lib/agents/trader";
import { rateLimited, verifyOwner } from "@/lib/auth";
import { vaultTier } from "@/lib/holder";
import { AgentRefused, hasClaude } from "@/lib/claude";
import { listOrders, saveOrder, addCouncil } from "@/lib/store";

export async function GET(req: Request) {
  const vault = new URL(req.url).searchParams.get("vault");
  if (!vault || !isAddress(vault)) return Response.json({ orders: [] });
  return Response.json({ orders: await listOrders(vault) });
}

/** The owner adds an order in their own words, signed with their wallet. */
export async function POST(req: Request) {
  const body = await req.json().catch(() => null);
  const text = typeof body?.text === "string" ? body.text.trim() : "";
  if (text.length < 6 || text.length > 400) return Response.json({ error: "Write the order in 6 to 400 characters." }, { status: 400 });

  const auth = await verifyOwner({ req, action: "Add order", vault: body?.vault, detail: text, issuedAt: body?.issuedAt, signature: body?.signature });
  if (!auth.ok) return Response.json({ error: auth.error }, { status: 403 });
  if (await rateLimited(`order:${auth.vault}`, 20, 3_600_000)) return Response.json({ error: "Too many orders this hour. Try again later." }, { status: 429 });

  const [{ tier }, current] = await Promise.all([vaultTier(auth.vault), listOrders(auth.vault)]);
  if (current.filter((o) => o.active).length >= tier.orders) {
    return Response.json({ error: `The ${tier.name} tier runs up to ${tier.orders} active orders per vault. Pause or remove one first.` }, { status: 409 });
  }

  const quick = quickParse(text);
  if (!quick && !hasClaude()) {
    return Response.json({ error: 'Write it like "Buy $50 of NVDA when it is 4% under its day average" or "Buy $25 of SPY every week".' }, { status: 422 });
  }
  try {
    const parsed = quick ?? (await parseOrder(text));
    const order = toOrder(parsed, auth.vault, text);
    if (typeof order === "string") return Response.json({ error: order }, { status: 422 });
    await saveOrder(order);
    await addCouncil({
      vault: order.vault,
      agent: order.kind === "rule" ? "trader" : "saver",
      kind: "note",
      text: `New order: ${parsed.restatement}`,
      tx: null,
    });
    return Response.json({ order, restatement: parsed.restatement });
  } catch (e) {
    const msg = e instanceof AgentRefused ? e.message : "The Trader could not read that order. Try different words.";
    return Response.json({ error: msg }, { status: 502 });
  }
}
