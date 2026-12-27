import { getAddress, isAddress } from "viem";
import { snapshotVault } from "@/lib/agents/value";
import { clientIp, isFactoryVault, rateLimited } from "@/lib/auth";
import { getQuotes } from "@/lib/prices";
import { listSnapshots } from "@/lib/store";

const RANGES = { "7d": 7, "30d": 30, all: 3650 } as const;

/** The vault's recorded value over time. Reading it also records a fresh point if the last is over an hour old. */
export async function GET(req: Request) {
  const url = new URL(req.url);
  const vault = url.searchParams.get("vault");
  if (!vault || !isAddress(vault)) return Response.json({ error: "Give a vault address." }, { status: 400 });
  const range = (url.searchParams.get("range") ?? "30d") as keyof typeof RANGES;
  const days = RANGES[range] ?? 30;
  if (!(await rateLimited(`history:${clientIp(req)}`, 120, 3_600_000)) && (await isFactoryVault(getAddress(vault)))) {
    await getQuotes()
      .then((q) => snapshotVault(getAddress(vault), q))
      .catch(() => null);
  }
  const since = new Date(Date.now() - days * 86_400_000).toISOString();
  const points = await listSnapshots(vault, since);
  return Response.json({ points: points.map((p) => ({ at: p.at, usd: Number(p.usd) })) });
}
