"use client";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import type { Hash } from "viem";
import { useWalletClient } from "wagmi";
import { explorer, publicClient } from "@/lib/chain";
import { Go } from "@/components/Btn";

// ------------------------------------------------------------------ toasts

type Toast = { id: number; tone: "done" | "error"; title: string; hash: Hash | null };

let toasts: Toast[] = [];
let nextId = 1;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

export function toast(t: Omit<Toast, "id">) {
  const id = nextId++;
  toasts = [...toasts.slice(-2), { ...t, id }];
  emit();
  window.setTimeout(() => dismiss(id), t.tone === "error" ? 9000 : 6000);
}

function dismiss(id: number) {
  toasts = toasts.filter((t) => t.id !== id);
  emit();
}

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};
const NONE: Toast[] = [];

/** Results of on-chain actions, stacked in a corner. Each one links to its transaction. */
export function Toasts() {
  const list = useSyncExternalStore(
    subscribe,
    () => toasts,
    () => NONE,
  );
  return (
    <div className="pointer-events-none fixed inset-x-3 bottom-3 z-[60] flex flex-col items-end gap-2 sm:inset-x-auto sm:bottom-6 sm:right-6" aria-live="polite" role="status">
      {list.map((t) => (
        <div key={t.id} className="toast on-dark pointer-events-auto flex w-full max-w-[380px] items-center gap-3 rounded-2xl bg-film py-3 pl-3 pr-2 text-white sm:w-[360px]">
          <span className={`toast-mark ${t.tone === "error" ? "toast-mark-error" : ""}`} aria-hidden="true">
            {t.tone === "error" ? (
              <svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                <path d="M8 4.5v4.5M8 11.6v.1" />
              </svg>
            ) : (
              <svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path className="toast-tick" pathLength={1} d="m3.5 8.4 2.9 2.9 6.1-6.6" />
              </svg>
            )}
          </span>
          <div className="min-w-0 flex-1">
            <p className="truncate text-[14px] font-semibold">{t.title}</p>
            {t.hash ? (
              <a className="link data text-[12px] text-mist" href={explorer(`tx/${t.hash}`)} target="_blank" rel="noreferrer">
                {t.hash.slice(0, 10)}… on the explorer
              </a>
            ) : null}
          </div>
          <button type="button" onClick={() => dismiss(t.id)} className="grid size-8 shrink-0 place-items-center rounded-full text-mist transition-colors hover:bg-white/10 hover:text-white" aria-label="Dismiss">
            <svg viewBox="0 0 16 16" width="12" height="12" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
              <path d="m4 4 8 8M12 4l-8 8" />
            </svg>
          </button>
        </div>
      ))}
    </div>
  );
}

// ------------------------------------------------------------------ one transaction

export type Phase = "idle" | "wallet" | "chain" | "done";

/**
 * Sends one wallet transaction and follows it: waiting on the wallet, then on Robinhood Chain,
 * then done for a moment. Success and failure also land as a toast.
 */
export function useTx() {
  const { data: wallet } = useWalletClient();
  const [state, setState] = useState<{ phase: Phase; error: string | null; hash: Hash | null }>({ phase: "idle", error: null, hash: null });
  const reset = useRef(0);
  useEffect(() => () => window.clearTimeout(reset.current), []);

  const run = useCallback(
    async (label: string, send: (w: NonNullable<typeof wallet>) => Promise<Hash>, doneTitle?: string) => {
      if (!wallet) return false;
      window.clearTimeout(reset.current);
      setState({ phase: "wallet", error: null, hash: null });
      try {
        const hash = await send(wallet);
        setState({ phase: "chain", error: null, hash });
        const r = await publicClient.waitForTransactionReceipt({ hash });
        if (r.status !== "success") throw new Error("The transaction reverted.");
        setState({ phase: "done", error: null, hash });
        toast({ tone: "done", title: doneTitle ?? `${label}: done`, hash });
        reset.current = window.setTimeout(() => setState((s) => ({ ...s, phase: "idle" })), 2400);
        return true;
      } catch (e) {
        const m = e instanceof Error ? (e as { shortMessage?: string }).shortMessage || e.message : String(e);
        const cancelled = /reject|denied/i.test(m);
        const error = cancelled ? `${label}: cancelled in your wallet` : `${label} failed: ${m.split("\n")[0]}`;
        setState({ phase: "idle", error, hash: null });
        if (!cancelled) toast({ tone: "error", title: `${label} failed`, hash: null });
        return false;
      }
    },
    [wallet],
  );
  return { ...state, busy: state.phase === "wallet" || state.phase === "chain", run, ready: Boolean(wallet) };
}

export type Tx = ReturnType<typeof useTx>;

/** What went wrong with the last attempt, under the button that made it. */
export function TxError({ tx, dark = false, className = "mt-3" }: { tx: Tx; dark?: boolean; className?: string }) {
  if (!tx.error) return null;
  return (
    <p role="alert" className={`${className} text-[14px] ${dark ? "text-l-r" : "text-ink-r"}`}>
      {tx.error}
    </p>
  );
}

/**
 * A button that carries its transaction's progress: the label turns into "Confirm in your wallet",
 * then a turning quark ring while the chain works, then a tick.
 */
export function TxButton({
  tx,
  onClick,
  disabled,
  children,
  done,
  go = false,
  className = "btn btn-ink",
}: {
  tx: Tx;
  onClick: () => void;
  disabled?: boolean;
  children: ReactNode;
  done: string;
  go?: boolean;
  className?: string;
}) {
  const label = tx.phase === "wallet" ? "Confirm in your wallet" : tx.phase === "chain" ? "On Robinhood Chain…" : tx.phase === "done" ? done : children;
  return (
    <button className={`${className} tx-btn`} data-phase={tx.phase} onClick={onClick} disabled={disabled || tx.busy} aria-busy={tx.busy || undefined}>
      {tx.phase === "chain" ? <span className="tx-ring" aria-hidden="true" /> : null}
      {tx.phase === "done" ? (
        <span className="tx-done" aria-hidden="true">
          <svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
            <path pathLength={1} d="m3.5 8.4 2.9 2.9 6.1-6.6" />
          </svg>
        </span>
      ) : null}
      <span className="lbl">
        <span key={tx.phase}>{label}</span>
      </span>
      {go && tx.phase === "idle" ? <Go /> : null}
    </button>
  );
}
