import { isAddress } from "viem";
import { listCouncil } from "@/lib/store";

export async function GET(req: Request) {
  const vault = new URL(req.url).searchParams.get("vault");
  return Response.json({ entries: await listCouncil(vault && isAddress(vault) ? vault : undefined, 80) });
}
