import { createAppKit } from "@reown/appkit/react";
import { WagmiAdapter } from "@reown/appkit-adapter-wagmi";
import { http } from "wagmi";
import { robinhood } from "@/lib/chain";

// Browser only, and only loaded when a visitor connects or comes back with a connected wallet.
const projectId = process.env.NEXT_PUBLIC_WC_PROJECT_ID || "";
const SITE = process.env.NEXT_PUBLIC_SITE_URL || "https://usebaryon.com";

const adapter = new WagmiAdapter({ networks: [robinhood], projectId, transports: { [robinhood.id]: http(robinhood.rpcUrls.default.http[0]) }, ssr: false });

export const config = adapter.wagmiConfig;
export const modal = createAppKit({
  adapters: [adapter],
  networks: [robinhood],
  defaultNetwork: robinhood,
  projectId,
  metadata: { name: "BARYON", description: "Three agents, one stock vault on Robinhood Chain.", url: SITE, icons: [`${SITE}/icon.svg`] },
  // Wallets only: a vault is owned by a wallet the user holds, so no email or social sign-in, and nothing to swap or buy here.
  features: { email: false, socials: false, swaps: false, onramp: false, send: false, receive: false, history: false, analytics: false },
  allowUnsupportedChain: false,
  themeMode: "dark",
  themeVariables: {
    "--apkt-font-family": "var(--font-funnel-sans), system-ui, sans-serif",
    "--apkt-accent": "#4d78ff",
    "--apkt-color-mix": "#07090c",
    "--apkt-color-mix-strength": 40,
    "--apkt-border-radius-master": "6px",
    "--apkt-z-index": 2000,
  },
});
