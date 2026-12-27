"use client";

import { useSyncExternalStore } from "react";
import { mergeQuotes, type Beat, type Quote } from "@/lib/quotes";

/**
 * Live prices for the whole page. However many parts of it show a price, they share one line to the
 * desk (/api/live). It is closed while the tab is hidden. If the line cannot be opened, prices are
 * asked for every few seconds instead.
 */
type State = { quotes: Quote[] | null; failed: boolean; live: boolean; at: number };
const EMPTY: State = { quotes: null, failed: false, live: false, at: 0 };
const QUIET_MS = 15_000; // the line speaks every second or two: this long without a word means it is dead
const ASK_MS = 4_000;
const RETRY_MS = 30_000;

let state = EMPTY;
const listeners = new Set<() => void>();
let line: EventSource | null = null;
let heard = 0;
let watchdog = 0;
let asking = 0;
let closing = 0;

function set(next: Partial<State>) {
  const merged = { ...state, ...next };
  if ((Object.keys(merged) as (keyof State)[]).every((k) => merged[k] === state[k])) return;
  state = merged;
  listeners.forEach((l) => l());
}

function open() {
  if (line || document.hidden || !listeners.size) return;
  heard = Date.now();
  const es = new EventSource("/api/live");
  line = es;
  es.onmessage = (e) => {
    heard = Date.now();
    window.clearInterval(asking);
    asking = 0;
    const b = JSON.parse(e.data) as Beat;
    set({ live: b.ok, failed: !b.ok, ...(b.q ? { quotes: mergeQuotes(state.quotes, b.q), at: heard } : {}) });
  };
  es.onerror = () => {
    // CONNECTING: the browser is already opening it again. CLOSED: it was refused.
    if (es.readyState === EventSource.CLOSED && line === es) fallBack();
  };
  window.clearInterval(watchdog);
  watchdog = window.setInterval(() => {
    if (line && Date.now() - heard > QUIET_MS) fallBack();
  }, 5_000);
}

function close() {
  line?.close();
  line = null;
  window.clearInterval(watchdog);
  window.clearInterval(asking);
  asking = 0;
}

function fallBack() {
  close();
  const since = Date.now();
  const ask = () => {
    if (Date.now() - since > RETRY_MS) {
      window.clearInterval(asking);
      asking = 0;
      open();
      return;
    }
    fetch("/api/quotes")
      .then((r) => r.json())
      .then((d) => (d.quotes ? set({ quotes: mergeQuotes(state.quotes, (d.quotes as Quote[]).filter((q) => q.price > 0)), failed: false, live: true, at: Date.now() }) : set({ failed: true, live: false })))
      .catch(() => set({ failed: true, live: false }));
  };
  asking = window.setInterval(ask, ASK_MS);
  ask();
}

const onVisibility = () => {
  if (document.hidden) close();
  else open();
};

function subscribe(l: () => void) {
  listeners.add(l);
  window.clearTimeout(closing);
  if (listeners.size === 1) document.addEventListener("visibilitychange", onVisibility);
  if (!line && !asking) open();
  return () => {
    listeners.delete(l);
    if (listeners.size) return;
    // moving to another page that shows prices keeps the same line
    closing = window.setTimeout(() => {
      if (listeners.size) return;
      document.removeEventListener("visibilitychange", onVisibility);
      close();
    }, 3_000);
  };
}

export const useQuotes = () =>
  useSyncExternalStore(
    subscribe,
    () => state,
    () => EMPTY,
  );
