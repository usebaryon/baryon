import { getAddress, isAddress } from "viem";
import { clientIp, rateLimited } from "@/lib/auth";
import { tokenBalance } from "@/lib/holder";
import { TIERS, tierFor, TOKEN_CA } from "@/lib/tiers";

/** The $BARYON a wallet holds and the tier it gives a vault it owns. Read-only. */
export async function GET(req: Request) {
  const wallet = new URL(req.url).searchParams.get("wallet")?.trim() ?? "";
  if (!isAddress(wallet)) return Response.json({ error: "Paste a wallet address that starts with 0x." }, { status: 400 });
  if (!TOKEN_CA) return Response.json({ error: "$BARYON is not live yet." }, { status: 409 });
  if (await rateLimited(`holder:${clientIp(req)}`, 30, 600_000)) return Response.json({ error: "Too many checks in a row. Wait a few minutes." }, { status: 429 });
  const balance = await tokenBalance(getAddress(wallet));
  const tier = tierFor(balance);
  const next = TIERS.find((t) => t.min > balance) ?? null;
  return Response.json({ balance, tier, next: next ? { name: next.name, need: next.min - balance } : null });
}
