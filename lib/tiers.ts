/** $BARYON holder tiers. They live off-chain, in the desk; the token contract and the vault never see them. */
export const TOKEN_CA = (process.env.NEXT_PUBLIC_TOKEN_CA || "") as `0x${string}` | "";

export type Tier = { name: "Open" | "Holder" | "Desk"; min: number; orders: number; questions: number };

export const TIERS: Tier[] = [
  { name: "Open", min: 0, orders: 5, questions: 20 },
  { name: "Holder", min: Number(process.env.NEXT_PUBLIC_TIER_HOLDER || 1_000_000), orders: 15, questions: 60 },
  { name: "Desk", min: Number(process.env.NEXT_PUBLIC_TIER_DESK || 10_000_000), orders: 40, questions: 150 },
];

/** Before the token exists everyone is on the open tier. */
export function tierFor(balance: number): Tier {
  if (!TOKEN_CA) return TIERS[0];
  return [...TIERS].reverse().find((t) => balance >= t.min) ?? TIERS[0];
}

export const fmtTokens = (n: number) => n.toLocaleString("en-US", { maximumFractionDigits: 0 });
