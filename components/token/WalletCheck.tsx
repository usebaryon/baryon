"use client";

import { useState } from "react";
import { Lbl } from "../Btn";

type Reply = { balance: number; tier: { name: string; orders: number; questions: number }; next: { name: string; need: number } | null };
const fmt = (n: number) => n.toLocaleString("en-US", { maximumFractionDigits: 0 });
const Q: Record<string, string> = { Open: "q-b", Holder: "q-g", Desk: "q-r" };

/** Paste the wallet that owns a vault and see its tier, read from chain. */
export function WalletCheck() {
  const [wallet, setWallet] = useState("");
  const [busy, setBusy] = useState(false);
  const [reply, setReply] = useState<Reply | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const check = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setErr(null);
    setReply(null);
    try {
      const r = await fetch(`/api/holder?wallet=${encodeURIComponent(wallet.trim())}`);
      const d = await r.json();
      if (!r.ok) throw new Error(d.error || "The check did not run.");
      setReply(d);
    } catch (x) {
      setErr(x instanceof Error ? x.message : String(x));
    } finally {
      setBusy(false);
    }
  };
  return (
    <div>
      <form onSubmit={check} className="flex flex-col gap-2.5 sm:flex-row">
        <label className="field flex-1">
          <span className="sr-only">Wallet address</span>
          <input className="data w-full bg-transparent text-[14px] outline-none" placeholder="0x… the wallet that owns your vault" value={wallet} onChange={(e) => setWallet(e.target.value)} spellCheck={false} autoComplete="off" />
        </label>
        <button type="submit" className="btn btn-ink" disabled={busy || wallet.trim().length < 42} aria-busy={busy}>
          <Lbl>{busy ? "Reading…" : "Check tier"}</Lbl>
        </button>
      </form>
      <div aria-live="polite">
        {err ? <p className="mt-3 text-[13.5px] text-ink-r">{err}</p> : null}
        {reply ? (
          <div className={`${Q[reply.tier.name] ?? "q-b"} tier-result mt-4`}>
            <p className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
              <span className="flex items-center gap-2 text-[17px] font-semibold">
                <i className="dot" />
                {reply.tier.name} tier
              </span>
              <span className="data text-[13px] text-pencil">{fmt(reply.balance)} $BARYON</span>
            </p>
            <p className="mt-1.5 text-[14px] text-graphite/75">
              {reply.tier.orders} orders running and {reply.tier.questions} desk questions an hour for each vault this wallet owns.
              {reply.next ? ` ${fmt(Math.ceil(reply.next.need))} more $BARYON reaches ${reply.next.name}.` : " That is the top tier."}
            </p>
          </div>
        ) : null}
      </div>
    </div>
  );
}
