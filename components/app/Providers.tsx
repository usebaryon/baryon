"use client";

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { createConfig, http, WagmiProvider, type Config } from "wagmi";
import { injected } from "wagmi/connectors";
import { robinhood } from "@/lib/chain";

/** The Reown project id. With it the Reown AppKit modal handles connecting; without it the page falls back to browser wallets. */
export const REOWN_ID = process.env.NEXT_PUBLIC_WC_PROJECT_ID || "";

// What the page starts with. Browser wallets announce themselves (EIP-6963), so the fallback needs nothing but the injected connector.
const base: Config = createConfig({ chains: [robinhood], connectors: [injected()], transports: { [robinhood.id]: http(robinhood.rpcUrls.default.http[0]) }, ssr: true });

// The Reown modal is several hundred KB, so it stays out of the page until someone connects.
let reown: Promise<typeof import("./reown")> | null = null;
const loadReown = () =>
  (reown ??= import("./reown").catch((e) => {
    reown = null; // a dropped download can be tried again
    throw e;
  }));

/** Whether this browser left the page with a wallet connected. */
function cameBack() {
  try {
    return localStorage.getItem("@appkit/connection_status") === "connected" || Boolean(localStorage.getItem("wagmi.recentConnectorId"));
  } catch {
    return false;
  }
}

type Boot = { restoring: boolean; prepare: () => void; open: () => Promise<void> };
const BootContext = createContext<Boot>({ restoring: false, prepare: () => {}, open: async () => {} });
export const useReown = () => useContext(BootContext);

export function Providers({ children }: { children: ReactNode }) {
  const [qc] = useState(() => new QueryClient());
  const [config, setConfig] = useState<Config>(base);
  const [restoring, setRestoring] = useState(false);

  const bring = useCallback(async () => {
    const m = await loadReown();
    setConfig(m.config);
    return m.modal;
  }, []);

  useEffect(() => {
    if (!REOWN_ID || !cameBack()) return;
    const t = setTimeout(() => {
      setRestoring(true);
      bring()
        .catch(() => {})
        .finally(() => setRestoring(false));
    }, 0);
    return () => clearTimeout(t);
  }, [bring]);

  const boot = useMemo<Boot>(
    () => ({
      restoring,
      prepare: () => void loadReown().catch(() => {}),
      open: async () => {
        await (await bring()).open({ view: "Connect" });
      },
    }),
    [restoring, bring],
  );

  return (
    // with Reown on, the starting config never reconnects by itself: Reown's own does, once loaded
    <WagmiProvider config={config} reconnectOnMount={!REOWN_ID || config !== base}>
      <QueryClientProvider client={qc}>
        <BootContext.Provider value={boot}>{children}</BootContext.Provider>
      </QueryClientProvider>
    </WagmiProvider>
  );
}
