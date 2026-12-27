import { addOrders } from "@/lib/agents/add-orders";
import { verifyOwner } from "@/lib/auth";
import { DEMO_MAX_ORDERS } from "@/lib/demo";
import { practiceDetail } from "@/lib/practice";

/** The owner moves orders they tried in the practice vault into a real one, under one signature. */
export async function POST(req: Request) {
  const body = await req.json().catch(() => null);
  const texts: string[] = Array.isArray(body?.texts) ? body.texts.filter((t: unknown): t is string => typeof t === "string").map((t: string) => t.trim()) : [];
  if (texts.length < 1 || texts.length > DEMO_MAX_ORDERS || texts.some((t) => t.length < 6 || t.length > 400)) {
    return Response.json({ error: `Pick between 1 and ${DEMO_MAX_ORDERS} practice orders.` }, { status: 400 });
  }
  const auth = await verifyOwner({ req, action: "Move practice orders", vault: body?.vault, detail: practiceDetail(texts), issuedAt: body?.issuedAt, signature: body?.signature });
  if (!auth.ok) return Response.json({ error: auth.error }, { status: 403 });

  const r = await addOrders({ vault: auth.vault, texts, label: "Moved from the practice vault", model: true });
  return r.ok ? Response.json({ orders: r.orders }) : Response.json({ error: r.error }, { status: r.status });
}
