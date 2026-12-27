import { isAddress } from "viem";
import { cleanAlert, describeAlert, MAX_ALERTS, vaultChannel } from "@/lib/alert-rules";
import { rateLimited, verifyOwner } from "@/lib/auth";
import { MARKETS } from "@/lib/markets";
import { deleteAlerts, listAlerts, newId, saveAlert } from "@/lib/store";

const shown = ({ id, symbol, kind, value, created_at, fired_at, active }: Awaited<ReturnType<typeof listAlerts>>[number]) => ({ id, symbol, kind, value, created_at, fired_at, active });

/** A vault's price alerts: the running ones, then those that fired in the last month. */
export async function GET(req: Request) {
  const vault = new URL(req.url).searchParams.get("vault");
  if (!vault || !isAddress(vault)) return Response.json({ alerts: [] });
  return Response.json({ alerts: (await listAlerts(vaultChannel(vault))).slice(0, 20).map(shown) });
}

/** The owner sets or removes a price alert, signed. An alert only tells; it never trades. */
export async function POST(req: Request) {
  const body = await req.json().catch(() => null);

  if (typeof body?.remove === "string") {
    const id = body.remove.slice(0, 64);
    const auth = await verifyOwner({ req, action: "Remove price alert", vault: body.vault, detail: id, issuedAt: body.issuedAt, signature: body.signature });
    if (!auth.ok) return Response.json({ error: auth.error }, { status: 403 });
    await deleteAlerts(vaultChannel(auth.vault), [id]);
    return Response.json({ ok: true });
  }

  const spec = cleanAlert(body, MARKETS.map((m) => m.symbol));
  if (typeof spec === "string") return Response.json({ error: spec }, { status: 400 });
  const auth = await verifyOwner({ req, action: "Set price alert", vault: body?.vault, detail: describeAlert(spec), issuedAt: body?.issuedAt, signature: body?.signature });
  if (!auth.ok) return Response.json({ error: auth.error }, { status: 403 });
  if (await rateLimited(`alert:${auth.vault}`, 30, 3_600_000)) return Response.json({ error: "Too many alerts this hour. Try again later." }, { status: 429 });

  const channel = vaultChannel(auth.vault);
  const running = (await listAlerts(channel)).filter((a) => a.active);
  if (running.length >= MAX_ALERTS) return Response.json({ error: `A vault runs up to ${MAX_ALERTS} alerts. Remove one first.` }, { status: 409 });
  if (running.some((a) => describeAlert(a) === describeAlert(spec))) return Response.json({ error: "That alert is already running." }, { status: 409 });
  const alert = { id: newId(), chat_id: channel, ...spec, created_at: new Date().toISOString(), fired_at: null, active: true };
  await saveAlert(alert);
  return Response.json({ alert: shown(alert) });
}
