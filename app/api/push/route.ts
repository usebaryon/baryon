import { isAddress } from "viem";
import { clientIp, rateLimited, verifyOwner } from "@/lib/auth";
import { hasPush, pushOne } from "@/lib/push";
import { deviceDetail, pushEndpoint } from "@/lib/push-shared";
import { deletePushSub, listPushSubs, savePushSub } from "@/lib/store";

const MAX_DEVICES = 10;
const bytes = (x: unknown, n: number) => (typeof x === "string" && /^[A-Za-z0-9_-]{16,200}={0,2}$/.test(x) && Buffer.from(x, "base64url").length === n ? x : null);

/** The owner sends a vault's trades and price alerts to this device (signed), or stops it. */
export async function POST(req: Request) {
  const body = await req.json().catch(() => null);
  const endpoint = pushEndpoint(body?.endpoint);
  if (!endpoint) return Response.json({ error: "This browser's push service is not one the desk can reach." }, { status: 400 });

  // Turning it off needs no signature: only this device knows its own push address.
  if (body.off === true) {
    if (await rateLimited(`push-off:${clientIp(req)}`, 60, 3_600_000)) return Response.json({ error: "Try again later." }, { status: 429 });
    await deletePushSub(endpoint, typeof body.vault === "string" && isAddress(body.vault) ? body.vault : undefined);
    return Response.json({ ok: true });
  }

  if (!hasPush()) return Response.json({ error: "Phone notifications are not switched on yet." }, { status: 503 });
  const p256dh = bytes(body.p256dh, 65);
  const auth = bytes(body.auth, 16);
  if (!p256dh || !auth) return Response.json({ error: "This browser gave no usable push key. Reload and try again." }, { status: 400 });

  const who = await verifyOwner({ req, action: "Turn on notifications", vault: body.vault, detail: deviceDetail(endpoint), issuedAt: body.issuedAt, signature: body.signature });
  if (!who.ok) return Response.json({ error: who.error }, { status: 403 });
  if (await rateLimited(`push:${who.vault}`, 20, 3_600_000)) return Response.json({ error: "Too many tries this hour. Try again later." }, { status: 429 });
  const have = await listPushSubs(who.vault);
  if (have.length >= MAX_DEVICES && !have.some((s) => s.endpoint === endpoint)) return Response.json({ error: `A vault notifies up to ${MAX_DEVICES} devices. Turn one off first.` }, { status: 409 });

  const sub = { endpoint, vault: who.vault.toLowerCase(), p256dh, auth, created_at: new Date().toISOString() };
  await savePushSub(sub);
  const sent = await pushOne(sub, { title: "Notifications are on", body: "This device now gets the vault's trades and price alerts.", url: "/app", tag: "push-on" });
  return Response.json({ ok: true, sent });
}
