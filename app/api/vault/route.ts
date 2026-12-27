import { isAddress, getAddress } from "viem";
import { tooManyReads } from "@/lib/auth";
import { readVault, executorAccount } from "@/lib/agents/desk";

/** Vault state for the app, read from chain, plus the address the agents sign with. */
export async function GET(req: Request) {
  const v = new URL(req.url).searchParams.get("address");
  const executor = executorAccount()?.address ?? null;
  if (!v || !isAddress(v)) return Response.json({ executor });
  if (tooManyReads(req, "vault", 60)) return Response.json({ executor, error: "Too many reads. Wait a minute." }, { status: 429 });
  try {
    const s = await readVault(getAddress(v));
    return Response.json({
      executor,
      vault: { ...s, maxTrade: s.maxTrade.toString(), dailyCap: s.dailyCap.toString(), remainingToday: s.remainingToday.toString(), usd: s.usd.toString() },
    });
  } catch {
    return Response.json({ executor, error: "That address is not a BARYON vault." }, { status: 404 });
  }
}
