import { keccak256, stringToHex } from "viem";

/** Set at deploy (npx web-push generate-vapid-keys). Without it the phone-notification switch stays hidden. */
export const PUSH_KEY = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY || "";

/** What the owner signs to send a vault's trades to this device: a short mark of the device's push address. */
export const deviceDetail = (endpoint: string) => `Device ${keccak256(stringToHex(endpoint)).slice(2, 18)}`;

// The server posts to this address, so only the browsers' own push services are accepted.
const HOSTS = [/^fcm\.googleapis\.com$/, /^jmt17\.google\.com$/, /^([a-z0-9-]+\.)*push\.services\.mozilla\.com$/, /^([a-z0-9-]+\.)*push\.apple\.com$/, /^([a-z0-9-]+\.)*notify\.windows\.com$/];

export function pushEndpoint(x: unknown): string | null {
  if (typeof x !== "string" || x.length > 1000) return null;
  try {
    const u = new URL(x);
    if (u.protocol !== "https:" || u.port || u.username || u.password) return null;
    return HOSTS.some((h) => h.test(u.hostname)) ? u.href : null;
  } catch {
    return null;
  }
}
