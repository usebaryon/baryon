"use client";

import { useMemo, useState, useSyncExternalStore } from "react";
import type { Address } from "viem";
import { Lbl } from "@/components/Btn";
import { cleanDemo, type DemoOrder } from "@/lib/demo";
import { PRACTICE_EVENT, PRACTICE_KEY, PRACTICE_MOVED, practiceDetail } from "@/lib/practice";
import { useSigner } from "./Orders";

const watch = (l: () => void) => {
  window.addEventListener("storage", l);
  window.addEventListener(PRACTICE_EVENT, l);
  return () => {
    window.removeEventListener("storage", l);
    window.removeEventListener(PRACTICE_EVENT, l);
  };
};
const parse = <T,>(raw: string | null, or: T): T => {
  try {
    return raw ? (JSON.parse(raw) as T) : or;
  } catch {
    return or;
  }
};

/** Orders the owner tried on /demo in this browser, ready to move into the real vault with one signature. */
export function PracticeOrders({ vault, allowed, room, onMoved }: { vault: Address; allowed: string[]; room: number | null; onMoved: (msg: string) => void }) {
  const sign = useSigner();
  const raw = useSyncExternalStore(watch, () => localStorage.getItem(PRACTICE_KEY), () => null);
  const movedRaw = useSyncExternalStore(watch, () => localStorage.getItem(PRACTICE_MOVED), () => null);
  const orders = useMemo(() => {
    const moved = new Set(parse<string[]>(movedRaw, []));
    const all = (cleanDemo(parse<unknown>(raw, null))?.orders ?? []) as (DemoOrder & { restatement?: string })[];
    return all.filter((o) => typeof o.text === "string" && o.text.trim().length >= 6 && !moved.has(o.id));
  }, [raw, movedRaw]);
  const [off, setOff] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (!orders.length) return null;

  const chosen = orders.filter((o) => !off.includes(o.id));
  const over = room !== null && chosen.length > room;
  const done = (ids: string[]) => {
    localStorage.setItem(PRACTICE_MOVED, JSON.stringify([...parse<string[]>(localStorage.getItem(PRACTICE_MOVED), []), ...ids].slice(-100)));
    window.dispatchEvent(new Event(PRACTICE_EVENT));
  };
  const move = async () => {
    setBusy(true);
    setError(null);
    try {
      const texts = chosen.map((o) => o.text.trim());
      const s = await sign("Move practice orders", vault, practiceDetail(texts));
      const r = await fetch("/api/orders/import", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ vault, texts, ...s }) });
      const d = await r.json();
      if (!r.ok) throw new Error(d.error || "The orders were not moved.");
      done(chosen.map((o) => o.id));
      onMoved(`Moved ${chosen.length} order${chosen.length > 1 ? "s" : ""} from your practice vault. They trade real funds from the next desk run on.`);
    } catch (e) {
      const m = e instanceof Error ? e.message : String(e);
      setError(/reject|denied/i.test(m) ? "Signing was cancelled in your wallet." : m.split("\n")[0]);
    } finally {
      setBusy(false);
    }
  };
  const closed = (o: DemoOrder) => (o.kind === "rebalance" ? (o.targets ?? []).map((t) => t.symbol).filter((x) => x !== "USDG") : [o.symbol]).filter((x) => !allowed.includes(x));

  return (
    <div className="q-b mt-5 rounded-2xl bg-table p-4 sm:p-5">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <p className="text-[15px] font-semibold">From your practice vault</p>
        <button type="button" className="link text-[13px] text-pencil" onClick={() => done(orders.map((o) => o.id))}>
          Not now
        </button>
      </div>
      <p className="mt-1 text-[13.5px] text-graphite/70">The orders you tried in this browser. Moved here, they trade this vault&apos;s real USDG and stocks, inside its limits.</p>
      <ul className="mt-3 flex flex-col gap-1.5">
        {orders.map((o) => (
          <li key={o.id}>
            <label className="flex cursor-pointer items-start gap-3 rounded-xl bg-white px-3.5 py-3">
              <input
                type="checkbox"
                className="mt-1 size-4 shrink-0 accent-graphite"
                checked={!off.includes(o.id)}
                onChange={(e) => setOff((x) => (e.target.checked ? x.filter((i) => i !== o.id) : [...x, o.id]))}
              />
              <span className="min-w-0">
                <span className="block text-[14.5px] [overflow-wrap:anywhere]">{o.restatement ?? o.text}</span>
                {closed(o).length ? (
                  <span className="mt-0.5 block text-[12.5px] text-pencil">
                    Waits until you open {closed(o).join(", ")} under Limits.
                  </span>
                ) : null}
              </span>
            </label>
          </li>
        ))}
      </ul>
      <div className="mt-3.5 flex flex-wrap items-center gap-3">
        <button type="button" className="btn btn-ink" onClick={move} disabled={busy || !chosen.length || over} aria-busy={busy}>
          <Lbl>{busy ? "Check your wallet" : chosen.length > 1 ? `Sign and move ${chosen.length} orders` : "Sign and move it"}</Lbl>
        </button>
        {over ? <span className="text-[13px] text-ink-r">{room > 0 ? `This vault has room for ${room} more. Untick some.` : "This vault's orders are full. Pause or remove one first."}</span> : null}
      </div>
      {error ? (
        <p role="alert" className="mt-2.5 text-[13.5px] text-ink-r">
          {error}
        </p>
      ) : null}
    </div>
  );
}
