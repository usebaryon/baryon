"use client";

import { useEffect, useRef, useState } from "react";
import { useQuotes } from "./quotes";
import { Roll } from "./Roll";

export const fmtUsd = (n: number) =>
  n >= 1000 ? n.toLocaleString("en-US", { maximumFractionDigits: 0 }) : n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** A whole amount of money: cents stay visible until the number is large, so a live total is seen to move. */
export const fmtTotal = (n: number) => n.toLocaleString("en-US", n >= 100_000 ? { maximumFractionDigits: 0 } : { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** A dot that breathes while prices are arriving live. */
export function LiveDot({ on }: { on: boolean }) {
  return <span className={`live-dot ${on ? "is-on" : ""}`} aria-hidden="true" />;
}

export function Move({ v }: { v: number }) {
  const pct = v * 100;
  if (Math.abs(pct) < 0.05) return <span className="data text-[11.5px] text-pencil">0.0%</span>;
  return (
    <span className={`data text-[11.5px] ${pct > 0 ? "text-ink-g" : "text-ink-r"}`}>
      {pct > 0 ? "+" : "−"}
      {Math.abs(pct).toFixed(1)}%
    </span>
  );
}

/** Live prices read from the Robinhood Chain pools the vaults trade in. */
export function Tape() {
  const { quotes, failed, live } = useQuotes();
  return (
    <div className="sheet overflow-hidden">
      <div className="flex flex-wrap items-baseline justify-between gap-2 px-5 pb-1 pt-4 sm:px-6">
        <span className="text-[15px] font-semibold">Prices in the vault pools</span>
        <span className="flex items-center gap-2 text-[13px] text-pencil">
          <LiveDot on={live} />
          {failed ? "The chain did not answer. Retrying." : quotes ? "Live, in USDG, from Uniswap v3 on Robinhood Chain" : "Reading the pools…"}
        </span>
      </div>
      <ul className="grid grid-cols-2 gap-2 p-3 sm:grid-cols-4 sm:p-4 lg:grid-cols-7">
        {(quotes ?? Array.from({ length: 14 }, () => null)).map((q, i) => (
          <li key={q?.symbol ?? i} className="tile px-4 py-3">
            {q ? (
              <>
                <div className="flex items-baseline justify-between gap-2">
                  <span className="text-[13.5px] font-semibold">{q.symbol}</span>
                  {q.vsDayAvg !== null ? <Move v={q.vsDayAvg} /> : null}
                </div>
                <div className="data mt-1 text-[16px]">
                  <Price value={q.price} />
                </div>
              </>
            ) : (
              <div className="skeleton h-[46px] !rounded-lg" />
            )}
          </li>
        ))}
      </ul>
      <p className="px-5 pb-4 text-[13px] text-pencil sm:px-6">
        The percentage compares the price now with the pool&apos;s own 24-hour average. Agents never trade far from the 30-minute average.
      </p>
    </div>
  );
}

/** The same prices as a running strip, for the dark band under the hero. Pauses on hover; still when motion is reduced. */
export function Marquee() {
  const { quotes, failed, live } = useQuotes();
  const items = quotes ?? [];
  const row = (hidden: boolean) => (
    <ul className="flex shrink-0 items-center" aria-hidden={hidden || undefined}>
      {items.map((q) => (
        <li key={q.symbol} className="flex items-baseline gap-3 px-7">
          <span className="text-[15px] font-semibold text-white">{q.symbol}</span>
          <span className="data text-[15px] text-white/80">
            <Price value={q.price} />
          </span>
          {q.vsDayAvg !== null ? <MoveLight v={q.vsDayAvg} /> : null}
          <span className="ml-4 h-1 w-1 rounded-full bg-white/20" />
        </li>
      ))}
    </ul>
  );
  return (
    <div className="on-dark relative border-y border-white/[0.07] bg-void py-5">
      <div className="mx-auto flex max-w-[1320px] items-center justify-between gap-4 px-5 pb-4 sm:px-8">
        <span className="flex items-center gap-2 text-[13px] font-medium text-white/60">
          <LiveDot on={live} />
          {failed ? "The chain did not answer. Retrying." : "Live from the vault pools on Robinhood Chain"}
        </span>
        <span className="hidden text-[13px] text-white/55 sm:inline">USDG · change vs the pool&apos;s 24h average</span>
      </div>
      <div className="group relative flex overflow-hidden [mask-image:linear-gradient(to_right,transparent,#000_8%,#000_92%,transparent)]">
        {items.length ? (
          <div className="flex w-max animate-marquee group-hover:[animation-play-state:paused] motion-reduce:animate-none">
            {row(false)}
            {row(true)}
          </div>
        ) : (
          <div className="flex gap-8 px-8" aria-hidden="true">
            {Array.from({ length: 8 }, (_, i) => (
              <span key={i} className="skeleton skeleton-dark h-5 w-36 !rounded" />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

/** A price whose digits roll to the new value, with a flash: green when it rose, red when it fell. */
export function Price({ value, prefix = "", format = fmtUsd }: { value: number; prefix?: string; format?: (n: number) => string }) {
  const el = useRef<HTMLSpanElement>(null);
  const shown = value > 0 ? prefix + format(value) : "—";
  const [last, setLast] = useState({ value, shown, dir: 0, n: 0 });
  // only a change one can see is worth a flash
  if (shown !== last.shown) setLast({ value, shown, dir: last.value > 0 && value > 0 ? Math.sign(value - last.value) : 0, n: last.n + 1 });
  useEffect(() => {
    if (!last.n || !el.current) return;
    // the same animation again: it plays only if it is taken off first
    el.current.style.animation = "none";
    void el.current.offsetWidth;
    el.current.style.animation = "";
  }, [last.n]);
  return (
    <span ref={el} className={`price ${last.dir > 0 ? "price-up" : last.dir < 0 ? "price-down" : ""}`}>
      {value > 0 ? <Roll text={shown} /> : "—"}
    </span>
  );
}

function MoveLight({ v }: { v: number }) {
  const pct = v * 100;
  if (Math.abs(pct) < 0.05) return <span className="data text-[12.5px] text-white/55">0.0%</span>;
  return (
    <span className={`data text-[12.5px] ${pct > 0 ? "text-l-g" : "text-l-r"}`}>
      {pct > 0 ? "+" : "−"}
      {Math.abs(pct).toFixed(1)}%
    </span>
  );
}
