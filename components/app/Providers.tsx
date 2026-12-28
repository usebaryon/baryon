"use client";

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useState, type ReactNode } from "react";
import { createConfig, http, WagmiProvider } from "wagmi";
import { injected } from "wagmi/connectors";
import { robinhood } from "@/lib/chain";
import { phoneWallet } from "./phone-wallet";

// Browser wallets announce themselves (EIP-6963); the injected connector covers the ones that do not.
const config = createConfig({
  chains: [robinhood],
  connectors: [injected(), phoneWallet()],
  transports: { [robinhood.id]: http(robinhood.rpcUrls.default.http[0]) },
  ssr: true,
});

export function Providers({ children }: { children: ReactNode }) {
  const [qc] = useState(() => new QueryClient());
  return (
    <WagmiProvider config={config}>
      <QueryClientProvider client={qc}>{children}</QueryClientProvider>
    </WagmiProvider>
  );
}
