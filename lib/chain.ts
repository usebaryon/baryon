import { createPublicClient, defineChain, getAddress, http, type Address } from "viem";

export const robinhood = defineChain({
  id: 4663,
  name: "Robinhood Chain",
  nativeCurrency: { name: "Ether", symbol: "ETH", decimals: 18 },
  rpcUrls: {
    default: { http: [process.env.NEXT_PUBLIC_ROBINHOOD_RPC_URL || "https://robinhood.drpc.org"] },
  },
  blockExplorers: {
    default: { name: "Blockscout", url: "https://robinhoodchain.blockscout.com" },
  },
  contracts: {
    multicall3: { address: "0xcA11bde05977b3631167028862bE2a173976CA11" },
  },
});

export const RPC_URL =
  process.env.ROBINHOOD_RPC_URL || process.env.NEXT_PUBLIC_ROBINHOOD_RPC_URL || "https://robinhood.drpc.org";

export const publicClient = createPublicClient({ chain: robinhood, transport: http(RPC_URL), pollingInterval: 1_000 });

export const USDG: Address = "0x5fc5360D0400a0Fd4f2af552ADD042D716F1d168";
export const USDG_DECIMALS = 6;
export const UNISWAP = {
  factory: getAddress("0x1f7d7550b1b028f7571e69a784071f0205fd2efa"),
  router: getAddress("0xcaf681a66d020601342297493863e78c959e5cb2"),
  quoter: getAddress("0x33e885ed0ec9bf04ecfb19341582aadcb4c8a9e7"),
} as const;

/** Set once the factory is deployed. Until then the app shows the vault flow read-only. */
export const FACTORY: Address | null = process.env.NEXT_PUBLIC_BARYON_FACTORY
  ? getAddress(process.env.NEXT_PUBLIC_BARYON_FACTORY)
  : null;

export const explorer = (path: string) => `https://robinhoodchain.blockscout.com/${path}`;
