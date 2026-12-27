import { addOrders } from "@/lib/agents/add-orders";
import { verifyOwner } from "@/lib/auth";
import { presetDetail } from "@/lib/presets";

/** The owner adds a ready-made strategy: several orders, one signature over all of them. */
export async function POST(req: Request) {
  const body = await req.json().catch(() => null);
  const name = typeof body?.name === "string" ? body.name.trim().slice(0, 40) : "";
  const texts: string[] = Array.isArray(body?.texts) ? body.texts.filter((t: unknown): t is string => typeof t === "string").map((t: string) => t.trim()) : [];
  if (!name || texts.length < 1 || texts.length > 5 || texts.some((t) => t.length < 6 || t.length > 200)) {
    return Response.json({ error: "That preset is not one the desk knows." }, { status: 400 });
  }
  const auth = await verifyOwner({ req, action: "Add preset", vault: body?.vault, detail: presetDetail(name, texts), issuedAt: body?.issuedAt, signature: body?.signature });
  if (!auth.ok) return Response.json({ error: auth.error }, { status: 403 });

  const r = await addOrders({ vault: auth.vault, texts, label: `New preset, ${name}` });
  return r.ok ? Response.json({ orders: r.orders }) : Response.json({ error: r.error }, { status: r.status });
}
