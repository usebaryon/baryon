import "server-only";
import { cacheLife } from "next/cache";
import { erc20Abi, formatUnits } from "viem";
import { publicClient } from "./chain";
import { TOKEN_CA } from "./tiers";

export type TokenMarket = {
  supply: number | null; // from the token contract
  price: number | null;
  change24h: number | null;
  marketCap: number | null;
  liquidity: number | null;
  volume24h: number | null;
  chart: string | null; // the pair's own DexScreener page, as their API gives it
  dex: string | null;
};

type Pair = {
  url?: string;
  dexId?: string;
  baseToken?: { address?: string };
  priceUsd?: string;
  priceChange?: { h24?: number };
  liquidity?: { usd?: number };
  marketCap?: number;
  fdv?: number;
  volume?: { h24?: number };
};

/**
 * $BARYON's numbers: supply read from the token contract, price and pool figures from DexScreener's
 * public API (the deepest pool where $BARYON is the base token). Anything that cannot be read is null
 * and is simply not shown. Cached for minutes.
 */
export async function tokenMarket(): Promise<TokenMarket | null> {
  "use cache";
  cacheLife("minutes");
  if (!TOKEN_CA) return null;
  const ca = TOKEN_CA.toLowerCase();
  const [supply, pair] = await Promise.all([
    Promise.all([
      publicClient.readContract({ address: TOKEN_CA, abi: erc20Abi, functionName: "totalSupply" }),
      publicClient.readContract({ address: TOKEN_CA, abi: erc20Abi, functionName: "decimals" }),
    ])
      .then(([s, d]) => Number(formatUnits(s, d)))
      .catch(() => null),
    fetch(`https://api.dexscreener.com/latest/dex/tokens/${TOKEN_CA}`, { headers: { accept: "application/json" } })
      .then((r) => (r.ok ? r.json() : null))
      .then((d: { pairs?: Pair[] } | null) =>
        (d?.pairs ?? []).filter((p) => p.baseToken?.address?.toLowerCase() === ca).sort((a, b) => (b.liquidity?.usd ?? 0) - (a.liquidity?.usd ?? 0))[0] ?? null,
      )
      .catch(() => null),
  ]);
  const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : typeof v === "string" && v && Number.isFinite(Number(v)) ? Number(v) : null);
  return {
    supply,
    price: num(pair?.priceUsd),
    change24h: num(pair?.priceChange?.h24),
    marketCap: num(pair?.marketCap) ?? num(pair?.fdv),
    liquidity: num(pair?.liquidity?.usd),
    volume24h: num(pair?.volume?.h24),
    chart: typeof pair?.url === "string" && pair.url.startsWith("https://dexscreener.com/") ? pair.url : null,
    dex: pair?.dexId ?? null,
  };
}
