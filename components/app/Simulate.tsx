"use client";

import { useId, useState } from "react";
import type { Address } from "viem";

type SimFill = { t: number; price: number; usd: number; units: number };
type Result =
  | { ok: false; reason: string }
  | {
      ok: true;
      from: number;
      to: number;
      side: "buy" | "sell";
      fills: SimFill[];
      usd: number;
      units: number;
      avgPrice: number | null;
      priceNow: number;
      worthNow: number;
      result: number;
      pct: number | null;
      basis: "paid" | "start" | null;
    };
type Reply = { symbol: string; days: number; stanceDays: number; result: Result; line: [number, number][] };

const money = (n: number) => `$${n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const day = (t: number) => new Date(t).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
const signed = (n: number) => `${n >= 0 ? "+" : "−"}${money(Math.abs(n))}`;

/**
 * "Test on past prices": runs the order being written over the pool's own hourly record and
 * shows when it would have filled. Read-only, and said plainly to be the past, not a forecast.
 */
export function Simulate({ text, parsed, vault }: { text: string; parsed: { kind: string; sell_all: boolean; trigger_kind: string; symbol: string }; vault: Address }) {
  const [state, setState] = useState<{ for: string; busy: boolean; reply: Reply | null; error: string | null }>({ for: "", busy: false, reply: null, error: null });
  const stale = state.for !== text;
  // a result belongs to the text it ran for: once the text changes it is no longer shown
  if (parsed.kind === "rebalance") return null;

  const run = async () => {
    setState({ for: text, busy: true, reply: null, error: null });
    try {
      const r = await fetch("/api/simulate", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ text, vault }) });
      const d = await r.json();
      if (!r.ok) throw new Error(d.error || "The test did not run.");
      setState({ for: text, busy: false, reply: d, error: null });
    } catch (e) {
      setState({ for: text, busy: false, reply: null, error: e instanceof Error ? e.message : String(e) });
    }
  };

  return (
    <div className="sim mt-2">
      {!state.reply || stale ? (
        <button type="button" className="sim-run" onClick={run} disabled={state.busy}>
          <svg viewBox="0 0 16 16" width="13" height="13" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M2 12.5 6 8l3 2.5 5-6" />
            <path d="M10.5 4.5H14V8" />
          </svg>
          {state.busy ? "Running it over past prices…" : `Test on ${parsed.symbol}'s past prices`}
        </button>
      ) : null}
      {state.error && !stale ? <p className="mt-2 text-[13px] text-ink-r">{state.error}</p> : null}
      {state.reply && !stale ? <SimCard reply={state.reply} parsed={parsed} onClose={() => setState({ for: "", busy: false, reply: null, error: null })} /> : null}
    </div>
  );
}

function SimCard({ reply, parsed, onClose }: { reply: Reply; parsed: { kind: string; sell_all: boolean; trigger_kind: string }; onClose: () => void }) {
  const r = reply.result;
  const span = reply.days === 1 ? "the last day" : `the last ${reply.days} days`;
  let head: string;
  let body: string | null = null;
  if (!r.ok) head = r.reason;
  else if (!r.fills.length) head = `It would not have filled in ${span} of the pool's record.`;
  else if (parsed.sell_all) {
    const f = r.fills[0];
    const move = ((r.priceNow - f.price) / f.price) * 100;
    head = `It would have sold every share on ${day(f.t)}, at ${money(f.price)}.`;
    body = `${reply.symbol} is ${money(r.priceNow)} now, ${Math.abs(move).toFixed(1)}% ${move >= 0 ? "higher" : "lower"} than then.`;
  } else {
    const n = r.fills.length;
    const times = n === 1 ? "once" : `${n} times`;
    if (r.side === "buy") {
      head = `It would have bought ${times} in ${span}: ${money(r.usd)} at an average ${money(r.avgPrice ?? 0)}.`;
      body = `Those shares are worth ${money(r.worthNow)} now: ${signed(r.result)}${r.pct !== null ? ` (${r.pct >= 0 ? "+" : "−"}${Math.abs(r.pct).toFixed(1)}%)` : ""} after fees.`;
    } else {
      head = `It would have sold ${times} in ${span}, for ${money(r.usd)} at an average ${money(r.avgPrice ?? 0)}.`;
      body = `Those shares are worth ${money(r.worthNow)} now, so selling came out ${r.result >= 0 ? "ahead" : "behind"} by ${money(Math.abs(r.result))}.`;
    }
  }
  const notes: string[] = [];
  if (r.ok && r.basis === "start") notes.push(`The agents have not bought ${reply.symbol} in this vault yet, so the rule is measured from ${money(reply.line[0]?.[1] ?? 0)}, the first price in the window.`);
  if (parsed.trigger_kind === "stance") notes.push(reply.stanceDays ? `The Researcher wrote a stance on ${reply.symbol} on ${reply.stanceDays} of these days.` : `No stored brief covers ${reply.symbol} in this window, so a stance rule had nothing to act on.`);
  return (
    <div className={`sim-card mt-2 ${parsed.kind === "rule" ? "q-g" : "q-b"}`} role="status">
      <div className="flex items-start justify-between gap-3">
        <p className="text-[14px] font-semibold leading-snug">{head}</p>
        <button type="button" onClick={onClose} className="sim-x" aria-label="Close the test">
          <svg viewBox="0 0 16 16" width="12" height="12" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true">
            <path d="m4 4 8 8M12 4l-8 8" />
          </svg>
        </button>
      </div>
      {body ? <p className="mt-1 text-[13.5px] text-graphite/80">{body}</p> : null}
      {reply.line.length > 1 ? <SimChart line={reply.line} fills={r.ok ? r.fills : []} side={r.ok ? r.side : "buy"} symbol={reply.symbol} /> : null}
      {notes.map((n) => (
        <p key={n} className="mt-1.5 text-[12.5px] text-graphite/65">
          {n}
        </p>
      ))}
      <p className="mt-2 text-[12px] text-pencil">
        Past prices from the pool&apos;s own hourly record ({reply.days === 1 ? "1 day" : `${reply.days} days`}), not a forecast. The 0.20% fee is in; the vault&apos;s daily budget and price band are not.
      </p>
    </div>
  );
}

function SimChart({ line, fills, side, symbol }: { line: [number, number][]; fills: SimFill[]; side: "buy" | "sell"; symbol: string }) {
  const id = useId();
  const w = 520;
  const h = 96;
  const pad = 6;
  const t0 = line[0][0];
  const t1 = line[line.length - 1][0];
  const ps = line.map((p) => p[1]);
  const lo = Math.min(...ps, ...fills.map((f) => f.price));
  const hi = Math.max(...ps, ...fills.map((f) => f.price));
  const x = (t: number) => pad + ((t - t0) / Math.max(1, t1 - t0)) * (w - pad * 2);
  const y = (p: number) => pad + (1 - (p - lo) / Math.max(1e-9, hi - lo)) * (h - pad * 2);
  const d = line.map((p, i) => `${i ? "L" : "M"}${x(p[0]).toFixed(1)} ${y(p[1]).toFixed(1)}`).join(" ");
  return (
    <figure className="mt-3">
      <svg viewBox={`0 0 ${w} ${h}`} className="h-24 w-full" role="img" aria-label={`${symbol} price over the window, with ${fills.length} test ${side === "buy" ? "buys" : "sales"} marked`}>
        <defs>
          <linearGradient id={`${id}-f`} x1="0" x2="0" y1="0" y2="1">
            <stop offset="0" stopColor="var(--q)" stopOpacity="0.16" />
            <stop offset="1" stopColor="var(--q)" stopOpacity="0" />
          </linearGradient>
        </defs>
        <path d={`${d} L${x(t1)} ${h} L${x(t0)} ${h} Z`} fill={`url(#${id}-f)`} />
        <path d={d} fill="none" stroke="var(--q)" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />
        {fills.map((f) => (
          <circle key={f.t} cx={x(f.t)} cy={y(f.price)} r="4.5" fill="#fff" stroke="var(--color-graphite)" strokeWidth="2">
            <title>{`${side === "buy" ? "Buy" : "Sale"} on ${day(f.t)} at ${money(f.price)}`}</title>
          </circle>
        ))}
      </svg>
      <figcaption className="data mt-1 flex justify-between text-[11px] text-pencil">
        <span>{day(t0)}</span>
        <span>
          {fills.length ? `● ${side === "buy" ? "buys" : "sales"} in the test` : `${symbol} hourly`}
        </span>
        <span>{day(t1)}</span>
      </figcaption>
    </figure>
  );
}
