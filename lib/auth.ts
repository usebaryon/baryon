import "server-only";
import { createHash, timingSafeEqual } from "node:crypto";
import { getAddress, hashMessage, isAddress, type Address } from "viem";
import { factoryAbi, vaultAbi } from "./abi";
import { FACTORY, publicClient } from "./chain";
import { countHit, spendSignature } from "./store";
import { ownerMessage } from "./message";

export { ownerMessage };


/** True if the BARYON factory opened `vault` (for `owner`, when given). */
export async function isFactoryVault(vault: Address, owner?: Address) {
  if (!FACTORY) return false;
  try {
    const who = owner ?? ((await publicClient.readContract({ address: vault, abi: vaultAbi, functionName: "owner" })) as Address);
    const list = (await publicClient.readContract({ address: FACTORY, abi: factoryAbi, functionName: "vaults", args: [who] })) as Address[];
    return list.some((x) => x.toLowerCase() === vault.toLowerCase());
  } catch {
    return false;
  }
}

/** Checks that `signature` is the vault owner's over `ownerMessage(...)`, issued in the last 10 minutes. */
export async function verifyOwner(input: {
  req: Request; // whose address the tries are counted against
  action: string;
  vault: unknown;
  detail: string;
  issuedAt: unknown;
  signature: unknown;
}): Promise<{ ok: true; vault: Address } | { ok: false; error: string }> {
  const { action, detail } = input;
  if (typeof input.vault !== "string" || !isAddress(input.vault)) return { ok: false, error: "Unknown vault address." };
  if (typeof input.issuedAt !== "string" || typeof input.signature !== "string") return { ok: false, error: "Sign the request in your wallet first." };
  if (!/^0x[0-9a-fA-F]{128,20000}$/.test(input.signature) || input.issuedAt.length > 40) return { ok: false, error: "Sign the request in your wallet first." };
  const age = Date.now() - Date.parse(input.issuedAt);
  if (!(age >= -60_000 && age < 600_000)) return { ok: false, error: "The signature expired. Sign again." };

  // each check below asks the chain, so guesses are counted before any of them
  if (await rateLimited(`sign:${clientIp(input.req)}`, 80, 600_000)) return { ok: false, error: "Too many tries. Wait a few minutes." };

  const vault = getAddress(input.vault);
  let owner: Address;
  try {
    owner = (await publicClient.readContract({ address: vault, abi: vaultAbi, functionName: "owner" })) as Address;
  } catch {
    return { ok: false, error: "That address is not a BARYON vault." };
  }
  // Only vaults the BARYON factory opened: a contract that merely claims an owner gets nothing.
  if (!(await isFactoryVault(vault, owner))) return { ok: false, error: "That address is not a BARYON vault." };

  const message = ownerMessage(action, vault, detail, input.issuedAt);
  const valid = await publicClient
    .verifyMessage({
      address: owner,
      message,
      signature: input.signature as `0x${string}`,
    })
    .catch(() => false);
  if (!valid) return { ok: false, error: "Only the vault owner can do this." };

  // Each signed message works once, whatever form its signature is sent in.
  if (!(await spendSignature(`${owner}:${hashMessage(message)}`))) return { ok: false, error: "That signature was already used. Sign again." };
  return { ok: true, vault };
}

/**
 * Per-key limiter for the endpoints that cost money or write. Counts in the store, so every
 * server instance shares one count; falls back to this instance's memory if the store is down.
 */
const hits = new Map<string, number[]>();
export async function rateLimited(key: string, max: number, windowMs: number) {
  try {
    return (await countHit(key, windowMs)) > max;
  } catch {
    const now = Date.now();
    const list = (hits.get(key) ?? []).filter((t) => now - t < windowMs);
    list.push(now);
    hits.set(key, list);
    return list.length > max;
  }
}

/** The caller's address as Vercel reports it. */
export function clientIp(req: Request) {
  return req.headers.get("x-real-ip") || req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "local";
}

/** Compares two secrets without giving away, by timing, how much of a guess was right. */
export function sameSecret(given: string | null, secret: string | undefined) {
  if (!secret || given === null) return false;
  const h = (x: string) => createHash("sha256").update(x).digest();
  return timingSafeEqual(h(given), h(secret));
}

export function cronAllowed(req: Request) {
  const secret = process.env.CRON_SECRET;
  return Boolean(secret) && sameSecret(req.headers.get("authorization"), `Bearer ${secret}`);
}

/** One ceiling a day for every question to the desk, web and Telegram together, so the model bill has a known top. */
export const chatBudgetSpent = () => rateLimited("chat:all", Number(process.env.CHAT_DAILY_MAX || 3000), 86_400_000);

/** A cheap per-caller limit kept in this instance's memory, for reads that ask the chain. */
const reads = new Map<string, { n: number; until: number }>();
export function tooManyReads(req: Request, name: string, max: number, windowMs = 60_000) {
  const now = Date.now();
  if (reads.size > 5000) for (const [k, v] of reads) if (v.until < now) reads.delete(k);
  const key = `${name}:${clientIp(req)}`;
  const r = reads.get(key);
  if (!r || r.until < now) {
    reads.set(key, { n: 1, until: now + windowMs });
    return false;
  }
  return ++r.n > max;
}
