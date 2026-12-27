import { revalidateTag } from "next/cache";
import { isAddress } from "viem";
import { rateLimited, verifyOwner } from "@/lib/auth";
import { LIST_DETAIL } from "@/lib/message";
import { isListed, setListed } from "@/lib/store";

/** Whether a vault is on the public board. */
export async function GET(req: Request) {
  const vault = new URL(req.url).searchParams.get("vault");
  if (!vault || !isAddress(vault)) return Response.json({ listed: false });
  return Response.json({ listed: await isListed(vault).catch(() => false) });
}

/** The owner puts their vault on the public board, or takes it off, signed with their wallet. */
export async function POST(req: Request) {
  const body = await req.json().catch(() => null);
  const on = body?.on === true;
  const auth = await verifyOwner({ req, action: on ? "List vault" : "Unlist vault", vault: body?.vault, detail: on ? LIST_DETAIL.on : LIST_DETAIL.off, issuedAt: body?.issuedAt, signature: body?.signature });
  if (!auth.ok) return Response.json({ error: auth.error }, { status: 403 });
  if (await rateLimited(`list:${auth.vault}`, 12, 3_600_000)) return Response.json({ error: "Too many changes this hour. Try again later." }, { status: 429 });
  await setListed(auth.vault, on);
  // the board shows the change on the next visit, not minutes later
  revalidateTag("board", { expire: 0 });
  return Response.json({ listed: on });
}
