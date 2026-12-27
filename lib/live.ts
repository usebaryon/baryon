import "server-only";
import { getQuotes } from "./prices";
import { changedQuotes, mergeQuotes, type Beat, type Quote } from "./quotes";

const EVERY_MS = 1_500;
const DOWN_MS = 12_000; // one missed read is nothing; this long without one is worth saying

const watchers = new Set<(b: Beat) => void>();
let sent: Quote[] | null = null;
let good = 0;
let timer: ReturnType<typeof setTimeout> | null = null;

/** Reads the pools once for everyone watching this instance, and passes on only what changed. */
async function beat() {
  const next = await getQuotes().catch(() => null);
  if (next?.some((q) => q.price > 0)) good = Date.now();
  const q = next ? changedQuotes(sent, next) : [];
  if (q.length) sent = mergeQuotes(sent, q);
  const msg: Beat = { ok: Date.now() - good < DOWN_MS, ...(q.length ? { q } : {}) };
  for (const tell of [...watchers]) tell(msg);
  timer = watchers.size ? setTimeout(beat, EVERY_MS) : null;
}

/** Calls `tell` with every price now and then with each change, until the returned function is called. The chain is read only while someone watches. */
export function watchQuotes(tell: (b: Beat) => void): () => void {
  if (!timer && !watchers.size) {
    sent = null; // prices from before the pause are not shown as current
    good = Date.now();
    watchers.add(tell);
    void beat();
  } else {
    watchers.add(tell);
    if (sent) tell({ ok: Date.now() - good < DOWN_MS, q: sent });
  }
  return () => void watchers.delete(tell);
}
