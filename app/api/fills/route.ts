import { isAddress } from "viem";
import { listFills } from "@/lib/store";

/** Every agent fill for one vault, oldest first: what each order bought or sold, and at what price. */
export async function GET(req: Request) {
  const vault = new URL(req.url).searchParams.get("vault");
  if (!vault || !isAddress(vault)) return Response.json({ error: "Give a vault address." }, { status: 400 });
  const rows = await listFills(vault);
  return Response.json({ fills: rows.map((r) => ({ id: r.id, order_id: r.order_id ?? null, agent: r.agent, tx: r.tx, at: r.at, ...r.fill! })) });
}
