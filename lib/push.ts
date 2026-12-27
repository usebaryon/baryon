import "server-only";
import { sendNotification } from "web-push";
import { PUSH_KEY } from "./push-shared";
import { deletePushSub, listPushSubs, type PushSub } from "./store";

const PRIVATE = process.env.VAPID_PRIVATE_KEY;
const SUBJECT = process.env.NEXT_PUBLIC_SITE_URL || "https://usebaryon.com";
export const hasPush = () => Boolean(PUSH_KEY && PRIVATE);

export type PushNote = { title: string; body: string; url: string; tag: string };

/** Sends one note to one device. A device that is gone is forgotten; any other failure is swallowed. */
export async function pushOne(s: PushSub, note: PushNote): Promise<boolean> {
  if (!hasPush()) return false;
  try {
    await sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, JSON.stringify({ ...note, body: note.body.slice(0, 400) }), {
      vapidDetails: { subject: SUBJECT, publicKey: PUSH_KEY, privateKey: PRIVATE! },
      TTL: 6 * 3600,
      timeout: 8_000,
    });
    return true;
  } catch (e) {
    const code = (e as { statusCode?: number }).statusCode;
    if (code === 404 || code === 410) await deletePushSub(s.endpoint).catch(() => {});
    return false;
  }
}

/** Sends a note to every device the vault's owner switched on. */
export async function pushVault(vault: string, note: PushNote) {
  if (!hasPush()) return;
  const subs = await listPushSubs(vault).catch(() => []);
  await Promise.all(subs.map((s) => pushOne(s, note)));
}
