import "server-only";
import { erc20Abi, formatUnits, getAddress, type Address } from "viem";
import { vaultAbi } from "./abi";
import { publicClient } from "./chain";
import { tierFor, TOKEN_CA, type Tier } from "./tiers";

/** $BARYON in the owner's wallet. 0 before the token exists or when the read fails. */
export async function tokenBalance(owner: Address): Promise<number> {
  if (!TOKEN_CA) return 0;
  try {
    const [raw, dec] = await Promise.all([
      publicClient.readContract({ address: TOKEN_CA, abi: erc20Abi, functionName: "balanceOf", args: [owner] }),
      publicClient.readContract({ address: TOKEN_CA, abi: erc20Abi, functionName: "decimals" }),
    ]);
    return Number(formatUnits(raw, dec));
  } catch {
    return 0;
  }
}

/** The tier of a vault, from the $BARYON its owner holds. */
export async function vaultTier(vault: string): Promise<{ tier: Tier; balance: number; owner: Address | null }> {
  try {
    const owner = (await publicClient.readContract({ address: getAddress(vault), abi: vaultAbi, functionName: "owner" })) as Address;
    const balance = await tokenBalance(owner);
    return { tier: tierFor(balance), balance, owner };
  } catch {
    return { tier: tierFor(0), balance: 0, owner: null };
  }
}
