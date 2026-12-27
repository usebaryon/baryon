import { isAddress } from "viem";
import { tooManyReads } from "@/lib/auth";
import { vaultTier } from "@/lib/holder";
import { listOrders } from "@/lib/store";

export async function GET(req: Request) {
  const vault = new URL(req.url).searchParams.get("vault");
  if (!vault || !isAddress(vault)) return Response.json({ error: "Unknown vault address." }, { status: 400 });
  if (tooManyReads(req, "tier", 60)) return Response.json({ error: "Too many reads. Wait a minute." }, { status: 429 });
  const [{ tier, balance }, orders] = await Promise.all([vaultTier(vault), listOrders(vault)]);
  return Response.json({ tier: tier.name, balance, orders: tier.orders, questions: tier.questions, active: orders.filter((o) => o.active).length });
}
