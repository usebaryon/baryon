"use client";

import { useEffect, useId, useRef, useState } from "react";

type Stance = "accumulate" | "hold" | "trim" | "watch";
type Mark = { day: string; at: number; stance: Stance; reason: string; price: number | null; next: number | null };
type Series = { symbol: string; days: number; line: [number, number][]; marks: Mark[] };

const COLOUR: Record<Stance, string> = { accumulate: "var(--color-q-g)", trim: "var(--color-q-r)", watch: "var(--color-q-b)", hold: "var(--color-pencil)" };
const money = (n: number) => `$${n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const day = (t: number) => new Date(t).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });

/** Each stock's stances on its price line, and what the price did in the 24 hours after each one. */
export function StanceHistory({ series }: { series: Series[] }) {
  const [pick, setPick] = useState(series[0]?.symbol ?? "");
  const [hover, setHover] = useState<Mark | null>(null);
  const s = series.find((x) => x.symbol === pick) ?? series[0];
  if (!s) return null;
  const moves = (st: Stance) => s.marks.filter((m) => m.stance === st && m.price && m.next).map((m) => ((m.next! - m.price!) / m.price!) * 100);
  const stats = (["accumulate", "hold", "trim", "watch"] as Stance[]).map((st) => ({ st, n: s.marks.filter((m) => m.stance === st).length, mv: moves(st) })).filter((x) => x.n);

  return (
    <div className="sheet p-6 sm:p-8">
      <div className="no-scrollbar -mx-1 flex gap-1.5 overflow-x-auto px-1 pb-1" role="group" aria-label="Stock">
        {series.map((x) => (
          <button
            key={x.symbol}
            className="pick shrink-0"
            aria-pressed={x.symbol === s.symbol}
            onClick={() => {
              setPick(x.symbol);
              setHover(null);
            }}
          >
            <span className="font-semibold">{x.symbol}</span>
            <span className="opacity-60">{x.marks.length}</span>
          </button>
        ))}
      </div>
      <Chart s={s} hover={hover} setHover={setHover} />
      <p className="mt-2 min-h-[2.6em] text-[13.5px] text-graphite/80" aria-live="polite">
        {hover ? (
          <>
            <span className="font-semibold" style={{ color: COLOUR[hover.stance] }}>
              {hover.stance}
            </span>{" "}
            on {hover.day}
            {hover.price ? ` at ${money(hover.price)}` : ""}: {hover.reason}
          </>
        ) : (
          <span className="text-graphite/60">Point at a stance to read the reason the Researcher gave.</span>
        )}
      </p>
      <dl className="mt-4 grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
        {stats.map(({ st, n, mv }) => {
          const avg = mv.length ? mv.reduce((a, b) => a + b, 0) / mv.length : null;
          return (
            <div key={st} className="tile px-4 py-3">
              <dt className="flex items-center gap-2 text-[13px] font-semibold">
                <i className="size-2 rounded-full" style={{ background: COLOUR[st] }} aria-hidden="true" />
                {st} <span className="font-normal text-pencil">× {n}</span>
              </dt>
              <dd className="data mt-1 text-[13px]">
                {avg === null ? (
                  <span className="text-pencil">no 24h price after it yet</span>
                ) : (
                  <>
                    <span className={avg >= 0 ? "text-ink-g" : "text-ink-r"}>
                      {avg >= 0 ? "+" : "−"}
                      {Math.abs(avg).toFixed(2)}%
                    </span>{" "}
                    <span className="text-pencil">
                      24h later, avg of {mv.length}
                    </span>
                  </>
                )}
              </dd>
            </div>
          );
        })}
      </dl>
      <p className="mt-4 text-[12.5px] text-pencil">
        Prices from the {s.symbol} pool&apos;s own hourly record ({s.days === 1 ? "1 day" : `${s.days} days`} kept on-chain). A move is measured from the pool price when the brief came out to the price 24 hours later. A short record says little: read it as a log, not a score.
      </p>
    </div>
  );
}

function Chart({ s, hover, setHover }: { s: Series; hover: Mark | null; setHover: (m: Mark | null) => void }) {
  const id = useId();
  // drawn at the width it is shown, so lines and marks keep their size on a phone
  const box = useRef<HTMLElement>(null);
  const drawn = s.line.length >= 2;
  const [w, setW] = useState(900);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setW(Math.max(280, Math.round(e.contentRect.width))));
    ro.observe(el);
    return () => ro.disconnect();
  }, [drawn]);
  const h = w < 560 ? 180 : 220;
  const pad = { l: 8, r: 8, t: 14, b: 22 };
  const pts = s.line;
  const shown = s.marks.filter((m) => m.price !== null);
  if (pts.length < 2) {
    return <p className="mt-6 rounded-2xl bg-table px-5 py-8 text-center text-[14px] text-graphite/65">The {s.symbol} pool has no price record to draw yet.</p>;
  }
  const t0 = pts[0][0];
  const t1 = pts[pts.length - 1][0];
  const vals = pts.map((p) => p[1]).concat(shown.map((m) => m.price!));
  const lo = Math.min(...vals);
  const hi = Math.max(...vals);
  const x = (t: number) => pad.l + ((t - t0) / Math.max(1, t1 - t0)) * (w - pad.l - pad.r);
  const y = (p: number) => pad.t + (1 - (p - lo) / Math.max(1e-9, hi - lo)) * (h - pad.t - pad.b);
  const d = pts.map((p, i) => `${i ? "L" : "M"}${x(p[0]).toFixed(1)} ${y(p[1]).toFixed(1)}`).join(" ");
  const inWindow = shown.filter((m) => m.at >= t0 - 3_600_000 && m.at <= t1 + 3_600_000);
  return (
    <figure ref={box} className="mt-5">
      <svg viewBox={`0 0 ${w} ${h}`} style={{ height: h }} className="w-full" role="img" aria-label={`${s.symbol} price with ${inWindow.length} Researcher stances marked`}>
        <defs>
          <linearGradient id={`${id}-a`} x1="0" x2="0" y1="0" y2="1">
            <stop offset="0" stopColor="var(--color-q-b)" stopOpacity="0.12" />
            <stop offset="1" stopColor="var(--color-q-b)" stopOpacity="0" />
          </linearGradient>
        </defs>
        <path d={`${d} L${x(t1)} ${h - pad.b} L${x(t0)} ${h - pad.b} Z`} fill={`url(#${id}-a)`} />
        <path d={d} fill="none" stroke="var(--color-graphite)" strokeWidth="1.8" strokeLinejoin="round" />
        {inWindow.map((m) => (
          <g key={m.day} onPointerEnter={() => setHover(m)} onFocus={() => setHover(m)} tabIndex={0} role="button" aria-label={`${m.stance} on ${m.day}`} className="cursor-pointer outline-none">
            <line x1={x(m.at)} x2={x(m.at)} y1={pad.t} y2={h - pad.b} stroke={COLOUR[m.stance]} strokeOpacity={hover?.day === m.day ? 0.5 : 0.18} strokeDasharray="2 4" />
            <circle cx={x(m.at)} cy={y(m.price!)} r={hover?.day === m.day ? 8 : 6} fill={COLOUR[m.stance]} stroke="#fff" strokeWidth="2.5" />
            <circle cx={x(m.at)} cy={y(m.price!)} r="16" fill="transparent" />
          </g>
        ))}
        <text x={pad.l} y={h - 6} className="fill-pencil text-[11px]" fontFamily="var(--font-mono)">
          {day(t0)}
        </text>
        <text x={w - pad.r} y={h - 6} textAnchor="end" className="fill-pencil text-[11px]" fontFamily="var(--font-mono)">
          {day(t1)}
        </text>
      </svg>
      {shown.length > inWindow.length ? (
        <figcaption className="text-[12px] text-pencil">{shown.length - inWindow.length} earlier stance{shown.length - inWindow.length > 1 ? "s" : ""} fall before the pool&apos;s record.</figcaption>
      ) : null}
    </figure>
  );
}
