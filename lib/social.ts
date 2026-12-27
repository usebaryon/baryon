/**
 * Where BARYON lives outside the site. Each one shows only once its env value is set, so the
 * site never links to an account that does not exist yet.
 */
const clean = (v: string | undefined) => v?.trim().replace(/^@/, "").replace(/^https?:\/\/(x\.com|twitter\.com|t\.me)\//, "") || "";

const X = clean(process.env.NEXT_PUBLIC_X_HANDLE);
const COMMUNITY = clean(process.env.NEXT_PUBLIC_TELEGRAM_COMMUNITY);
const BOT = clean(process.env.NEXT_PUBLIC_TELEGRAM_BOT);

export type SocialKind = "x" | "telegram" | "bot";
export type Social = { kind: SocialKind; name: string; handle: string; href: string; verb: string; about: string };

export const SOCIALS: Social[] = [
  X ? { kind: "x" as const, name: "X", handle: `@${X}`, href: `https://x.com/${X}`, verb: "Follow", about: "Desk news, launches and the daily brief." } : null,
  COMMUNITY ? { kind: "telegram" as const, name: "Telegram", handle: `t.me/${COMMUNITY}`, href: `https://t.me/${COMMUNITY}`, verb: "Join", about: "The community: questions, ideas, vault talk." } : null,
  BOT ? { kind: "bot" as const, name: "Desk bot", handle: `@${BOT}`, href: `https://t.me/${BOT}`, verb: "Open", about: "Your vault's trades and the brief, in a chat." } : null,
].filter((s): s is Social => s !== null);

/** The exact Pons page for $BARYON, set at launch. No link is guessed. */
export const BUY_URL = process.env.NEXT_PUBLIC_TOKEN_BUY_URL?.trim() || "";
