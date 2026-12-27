"use client";

import { useEffect, useId, useMemo, useRef, useState, type CSSProperties } from "react";
import type { Address } from "viem";

type Point = { at: string; usd: number };
const RANGES = [
  ["7d", "7 days"],
  ["30d", "30 days"],
  ["all", "All"],
] as const;
type Range = (typeof RANGES)[number][0];

const money = (n: number) => `$${n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const short = (n: number) => (Math.abs(n) >= 10_000 ? `$${(n / 1000).toLocaleString("en-US", { maximumFractionDigits: 1 })}k` : `$${n.toLocaleString("en-US", { maximumFractionDigits: n < 100 ? 2 : 0 })}`);
const stamp = (iso: string) => new Date(iso).toLocaleString("en-US", { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "UTC" }) + " UTC";
const day = (ms: number) => new Date(ms).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
const clock = (ms: number) => new Date(ms).toLocaleTimeString("en-US", { hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone: "UTC" });

/** Round, even steps for the value axis: 3 to 5 lines that cover the range. */
function ticks(lo: number, hi: number) {
  const span = hi - lo || Math.abs(hi) || 1;
  const raw = span / 4;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((k) => k * mag).find((s) => span / s <= 5) ?? 10 * mag;
  const start = Math.floor(lo / step) * step;
  const out: number[] = [];
  for (let v = start; v <= hi + step * 0.001; v += step) out.push(Math.round(v * 1e6) / 1e6);
  if (out[out.length - 1] < hi) out.push(out[out.length - 1] + step);
  return out;
}

/**
 * The vault's value over time, drawn only from points the desk recorded on chain reads.
 * One series, so no legend; a crosshair and tooltip on hover or arrow keys; a table view.
 */
/** The recorded value over time, ending in `now`: what the vault is worth at live prices. */
export function ValueChart({ vault, tick = 0, now = null }: { vault: Address; tick?: number; now?: { at: number; usd: number } | null }) {
  const [range, setRange] = useState<Range>("30d");
  const [state, setState] = useState<{ key: string; points: Point[] } | null>(null);
  const [hover, setHover] = useState<number | null>(null);
  const [table, setTable] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(640);
  const gid = useId().replace(/:/g, "");
  const key = `${vault}:${range}:${tick}`;

  useEffect(() => {
    let live = true;
    fetch(`/api/history?vault=${vault}&range=${range}`)
      .then((r) => r.json())
      .then((d) => live && setState({ key, points: d.points ?? [] }))
      .catch(() => live && setState({ key, points: [] }));
    return () => {
      live = false;
    };
  }, [vault, range, key]);

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setW(Math.max(260, Math.round(e.contentRect.width))));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const nowAt = now?.at ?? 0;
  const nowUsd = now ? Math.round(now.usd * 100) / 100 : 0;
  const points = useMemo(() => {
    const past = state?.key === key ? state.points : null;
    if (!past?.length || !nowAt || nowAt <= Date.parse(past[past.length - 1].at)) return past;
    return [...past, { at: new Date(nowAt).toISOString(), usd: nowUsd }];
  }, [state, key, nowAt, nowUsd]);
  const H = 200;
  const pad = { l: 8, r: 64, t: 14, b: 26 };

  const geo = useMemo(() => {
    if (!points || points.length < 2) return null;
    const xs = points.map((p) => Date.parse(p.at));
    const ys = points.map((p) => p.usd);
    let lo = Math.min(...ys);
    let hi = Math.max(...ys);
    if (hi - lo < Math.max(1, hi * 0.002)) {
      lo -= Math.max(1, hi * 0.002);
      hi += Math.max(1, hi * 0.002);
    }
    const yt = ticks(lo, hi);
    const y0 = yt[0];
    const y1 = yt[yt.length - 1];
    const x0 = xs[0];
    const x1 = xs[xs.length - 1];
    const X = (t: number) => pad.l + ((t - x0) / (x1 - x0 || 1)) * (w - pad.l - pad.r);
    const Y = (v: number) => pad.t + (1 - (v - y0) / (y1 - y0 || 1)) * (H - pad.t - pad.b);
    const line = points.map((p, i) => `${i ? "L" : "M"}${X(xs[i]).toFixed(1)},${Y(p.usd).toFixed(1)}`).join("");
    const area = `${line}L${X(x1).toFixed(1)},${H - pad.b}L${X(x0).toFixed(1)},${H - pad.b}Z`;
    const xLabels = [x0, x0 + (x1 - x0) / 2, x1];
    return { xs, X, Y, yt, line, area, xLabels };
  }, [points, w, pad.l, pad.r, pad.t, pad.b]);

  const first = points?.[0]?.usd ?? null;
  const last = points?.[points.length - 1]?.usd ?? null;
  const change = first !== null && last !== null && points && points.length > 1 ? last - first : null;
  const hp = hover !== null && points ? points[hover] : null;

  const pick = (clientX: number) => {
    if (!geo || !box.current || !points) return;
    const r = box.current.getBoundingClientRect();
    const x = clientX - r.left;
    let best = 0;
    let bd = Infinity;
    geo.xs.forEach((t, i) => {
      const d = Math.abs(geo.X(t) - x);
      if (d < bd) {
        bd = d;
        best = i;
      }
    });
    setHover(best);
  };

  return (
    <section className="sheet p-6 sm:p-8" aria-labelledby={`${gid}-h`}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 id={`${gid}-h`} className="display text-[24px]">
            Value
          </h2>
          <p className="data mt-1 text-[12.5px] text-pencil">
            {hp ? (
              <>
                <span className="text-graphite">{money(hp.usd)}</span> · {stamp(hp.at)}
              </>
            ) : change !== null ? (
              // value, not performance: deposits and withdrawals move this line as much as trades do
              <>
                <span className="text-graphite">{money(last!)}</span> now · {money(first!)} on {stamp(points![0].at)} · deposits and withdrawals count
              </>
            ) : (
              "Recorded by the desk every hour, from chain reads"
            )}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <div className="segmented seg-sm" role="group" aria-label="Time range" style={{ "--n": RANGES.length, "--i": Math.max(0, RANGES.findIndex((r) => r[0] === range)) } as CSSProperties}>
            <span className="segmented-marker" aria-hidden="true" />
            {RANGES.map(([k, label]) => (
              <button
                key={k}
                type="button"
                aria-pressed={range === k}
                onClick={() => {
                  setHover(null);
                  setRange(k);
                }}
              >
                {label}
              </button>
            ))}
          </div>
          {points && points.length > 1 ? (
            <button type="button" onClick={() => setTable((x) => !x)} aria-pressed={table} className="rounded-full bg-table px-3 py-1.5 text-[12.5px] font-semibold transition-colors hover:bg-rule">
              {table ? "Chart" : "Table"}
            </button>
          ) : null}
        </div>
      </div>

      <div ref={box} className="relative mt-5">
        {points === null ? (
          <div className="skeleton h-[200px] !rounded-2xl" />
        ) : !geo ? (
          <div className="grid h-[200px] place-items-center rounded-2xl border border-dashed border-rule px-6 text-center text-[14px] text-graphite/65">
            {points.length === 1
              ? `First point recorded: ${money(points[0].usd)}. The line starts with the next one, about an hour from now.`
              : "The desk records the value every hour once the vault has an order. The line fills in from there."}
          </div>
        ) : table ? (
          <div className="max-h-[260px] overflow-auto rounded-2xl border border-rule">
            <table className="data w-full text-left text-[12.5px]">
              <caption className="sr-only">Vault value over time</caption>
              <thead className="sticky top-0 bg-sheet">
                <tr className="label">
                  <th className="px-4 py-2 font-normal">Time (UTC)</th>
                  <th className="px-4 py-2 text-right font-normal">Value</th>
                </tr>
              </thead>
              <tbody>
                {[...points].reverse().map((p) => (
                  <tr key={p.at} className="border-t border-rule/70">
                    <td className="px-4 py-2">{stamp(p.at)}</td>
                    <td className="px-4 py-2 text-right">{money(p.usd)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <svg
            width={w}
            height={H}
            viewBox={`0 0 ${w} ${H}`}
            className="block touch-pan-y outline-none focus-visible:rounded-xl focus-visible:ring-2 focus-visible:ring-graphite"
            role="img"
            aria-label={`Vault value from ${money(points[0].usd)} to ${money(points[points.length - 1].usd)}. Use the arrow keys to read each point.`}
            tabIndex={0}
            onPointerMove={(e) => pick(e.clientX)}
            onPointerDown={(e) => pick(e.clientX)}
            onPointerLeave={() => setHover(null)}
            onBlur={() => setHover(null)}
            onKeyDown={(e) => {
              if (e.key !== "ArrowLeft" && e.key !== "ArrowRight" && e.key !== "Home" && e.key !== "End") return;
              e.preventDefault();
              const n = points.length - 1;
              setHover((h) => {
                if (e.key === "Home") return 0;
                if (e.key === "End") return n;
                const cur = h ?? n;
                return Math.max(0, Math.min(n, cur + (e.key === "ArrowLeft" ? -1 : 1)));
              });
            }}
          >
            <defs>
              <linearGradient id={`${gid}-fill`} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#4d78ff" stopOpacity="0.18" />
                <stop offset="100%" stopColor="#4d78ff" stopOpacity="0" />
              </linearGradient>
              <linearGradient id={`${gid}-line`} x1="0" y1="0" x2="1" y2="0">
                <stop offset="0%" stopColor="#4d78ff" />
                <stop offset="100%" stopColor="#3a5fe0" />
              </linearGradient>
            </defs>
            {/* recessive grid and value axis on the right */}
            {geo.yt.map((v) => (
              <g key={v}>
                <line x1={pad.l} x2={w - pad.r} y1={geo.Y(v)} y2={geo.Y(v)} stroke="#d9dee3" strokeWidth="1" strokeDasharray={v === geo.yt[0] ? undefined : "2 4"} />
                <text x={w - pad.r + 8} y={geo.Y(v) + 4} fontSize="11" fill="#5f6873" className="font-mono">
                  {short(v)}
                </text>
              </g>
            ))}
            {geo.xLabels.map((t, i) => (w < 460 && i === 1 ? null : 
              <text key={i} x={geo.X(t)} y={H - 6} fontSize="11" fill="#5f6873" textAnchor={i === 0 ? "start" : i === 2 ? "end" : "middle"} className="font-mono">
                {geo.xLabels[2] - geo.xLabels[0] < 2 * 86_400_000 ? (i === 0 || day(t) !== day(geo.xLabels[i - 1]) ? `${day(t)} ${clock(t)}` : clock(t)) : day(t)}
              </text>
            ))}
            <path d={geo.area} fill={`url(#${gid}-fill)`} />
            <path d={geo.line} fill="none" stroke={`url(#${gid}-line)`} strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" className="value-line" pathLength={1} />
            {/* the latest point */}
            <circle cx={geo.X(geo.xs[geo.xs.length - 1])} cy={geo.Y(points[points.length - 1].usd)} r="4" fill="#4d78ff" stroke="#fff" strokeWidth="2" />
            {hp && hover !== null ? (
              <g pointerEvents="none">
                <line x1={geo.X(geo.xs[hover])} x2={geo.X(geo.xs[hover])} y1={pad.t} y2={H - pad.b} stroke="#14181e" strokeOpacity="0.35" strokeWidth="1" />
                <circle cx={geo.X(geo.xs[hover])} cy={geo.Y(hp.usd)} r="5" fill="#4d78ff" stroke="#fff" strokeWidth="2" />
              </g>
            ) : null}
          </svg>
        )}
        {hp && hover !== null && geo && !table ? (
          <div
            className="data pointer-events-none absolute top-0 z-10 -translate-x-1/2 whitespace-nowrap rounded-xl bg-film px-3 py-2 text-[12px] text-white shadow-[0_12px_28px_-14px_rgb(7_9_12/0.8)]"
            style={{ left: Math.max(70, Math.min(w - 70, geo.X(geo.xs[hover]))) }}
            aria-hidden="true"
          >
            <div className="font-semibold">{money(hp.usd)}</div>
            <div className="text-mist">{stamp(hp.at)}</div>
          </div>
        ) : null}
      </div>
    </section>
  );
}
