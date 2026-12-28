import type { Connector } from "wagmi";
import { metaMask } from "wagmi/connectors";

export const PHONE_ID = "metaMaskPhone";
const PAIRED = "baryon:phone-wallet";
// MetaMask's library keeps one client per page under this name, and its pairing state in this database
const SHARED = "__METAMASK_CONNECT_MULTICHAIN_SINGLETON__";
const STORE = "mmconnect-kv-store";

type Client = { storage?: { removeTransportType?: () => Promise<void> }; dappClient?: { disconnect(): Promise<void> } };
const page = globalThis as unknown as Record<string, Promise<Client> | undefined>;

const mark = (on: boolean) => {
  try {
    if (on) localStorage.setItem(PAIRED, "1");
    else localStorage.removeItem(PAIRED);
  } catch {}
};
const paired = () => {
  try {
    return localStorage.getItem(PAIRED) === "1";
  } catch {
    return false;
  }
};

// When a phone was sent to the app, kept for this tab only.
const LEFT = "baryon:left-for-wallet";
const leftForApp = (on: boolean) => {
  try {
    if (on) sessionStorage.setItem(LEFT, String(Date.now()));
    else sessionStorage.removeItem(LEFT);
  } catch {}
};
const justLeft = () => {
  try {
    return Date.now() - Number(sessionStorage.getItem(LEFT) ?? 0) < 120_000;
  } catch {
    return false;
  }
};

/** Leftovers of a code nobody scanned make the library look for that phone for ten seconds before it shows a new one. */
async function forgetOldCode() {
  const known = await indexedDB.databases?.().catch(() => []);
  if (!known?.some((d) => d.name === STORE)) return;
  await new Promise<void>((done) => {
    window.setTimeout(done, 800);
    const open = indexedDB.open(STORE);
    open.onerror = () => done();
    open.onsuccess = () => {
      const db = open.result;
      const names = [...db.objectStoreNames];
      if (names.length) {
        const t = db.transaction(names, "readwrite");
        for (const n of names) t.objectStore(n).clear();
        t.oncomplete = t.onerror = t.onabort = () => done();
      } else done();
      db.close(); // waits for the transaction by itself
    };
  });
}

/**
 * MetaMask on the visitor's phone, paired straight with MetaMask's own relay, so no project id or
 * account is needed. On a computer it hands out a link to show as a QR code (a `display_uri` message);
 * on a phone it opens the app itself.
 *
 * Its code is large, so nothing of it loads until someone picks it or comes back with a phone paired.
 * A MetaMask extension is left alone: it announces itself and connects like any other browser wallet.
 */
export function phoneWallet() {
  const onPhone = typeof navigator !== "undefined" && /android|iphone|ipad|ipod/i.test(navigator.userAgent);
  const options: Parameters<typeof metaMask>[0] = {
    headless: true,
    ui: { preferExtension: onPhone },
    mobile: { useDeeplink: false }, // the https link: it leads to the store when the app is not installed
    ...(typeof window === "undefined" ? {} : { dapp: { name: "BARYON", url: window.location.origin, iconUrl: `${window.location.origin}/icon-192.png` } }),
  };

  return ((config: Parameters<ReturnType<typeof metaMask>>[0]) => {
    type Inner = ReturnType<ReturnType<typeof metaMask>>;
    let attempt = 0;
    let picked = false;

    // Every attempt has a client of its own, and only the current one may speak to the site.
    const build = (): Inner => {
      const mine = ++attempt;
      const emitter = Object.create(config.emitter) as typeof config.emitter;
      emitter.emit = ((...a: Parameters<typeof config.emitter.emit>) => {
        if (mine === attempt) config.emitter.emit(...a);
      }) as typeof config.emitter.emit;
      return metaMask(options)({ chains: config.chains, storage: config.storage, transports: config.transports, providers: [], emitter });
    };
    let c = build();

    let closing: Promise<unknown> = Promise.resolve();
    const close = async (old: Promise<Client> | undefined) => {
      const client = await old?.catch(() => undefined);
      if (!client) return;
      // its request still runs out later on; by then it must not wipe what a newer one saved
      if (client.storage) client.storage.removeTransportType = async () => {};
      try {
        await client.dappClient?.disconnect();
      } catch {} // never got as far as a code
    };
    const abandon = () => {
      const old = page[SHARED];
      page[SHARED] = undefined;
      picked = false;
      leftForApp(false);
      c = build();
      // a relay that does not answer must not hold up the next code
      closing = Promise.race([close(old), new Promise((done) => setTimeout(done, 1500))]);
      return closing;
    };

    return {
      id: PHONE_ID,
      name: "MetaMask on your phone",
      type: c.type,
      abandon,
      async connect(p: Parameters<Inner["connect"]>[0]) {
        await closing;
        // a phone may reload this page while its wallet is open: then the request it just approved is picked up again
        if (!picked && !paired() && !(onPhone && justLeft())) await forgetOldCode().catch(() => {});
        picked = true;
        if (onPhone) leftForApp(true);
        try {
          const r = await c.connect(p);
          mark(true);
          return r;
        } finally {
          leftForApp(false);
        }
      },
      async disconnect() {
        mark(false);
        return c.disconnect();
      },
      getAccounts: () => c.getAccounts(),
      getChainId: () => c.getChainId(),
      switchChain: (p: Parameters<NonNullable<Inner["switchChain"]>>[0]) => c.switchChain!(p),
      // undefined makes wagmi skip it when it looks for a wallet to restore
      getProvider: async () => (picked || paired() ? c.getProvider() : undefined),
      isAuthorized: async () => (picked || paired() ? c.isAuthorized() : false),
      onAccountsChanged: (a: string[]) => c.onAccountsChanged(a),
      onChainChanged: (id: string) => c.onChainChanged(id),
      onDisconnect: (e?: Error) => c.onDisconnect(e),
    };
  }) as unknown as ReturnType<typeof metaMask>;
}

/** Drops a pairing nobody has approved yet, so the next one starts clean. */
export const abandonPairing = (phone: Connector | undefined) => (phone as unknown as { abandon?: () => Promise<void> } | undefined)?.abandon?.() ?? Promise.resolve();
