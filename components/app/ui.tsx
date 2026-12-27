"use client";

import { holdingColour } from "@/lib/colours";

import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";

/** An on/off switch. On, its knob carries the three quark colours. */
export function Toggle({
  checked,
  onChange,
  disabled,
  label,
  tone = "light",
}: {
  checked: boolean;
  onChange: (next: boolean) => void;
  disabled?: boolean;
  label: string;
  tone?: "light" | "dark";
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={`toggle ${tone === "dark" ? "toggle-dark" : ""}`}
    >
      <span className="toggle-knob" />
    </button>
  );
}

/** A slider whose filled part runs through the quark colours. */
export function Range({
  value,
  onChange,
  min,
  max,
  step,
  label,
  format,
}: {
  value: number;
  onChange: (v: number) => void;
  min: number;
  max: number;
  step: number;
  label: string;
  format: (v: number) => string;
}) {
  const pct = ((Math.min(max, Math.max(min, value || min)) - min) / (max - min)) * 100;
  return (
    <div>
      <input
        type="range"
        className="range"
        min={min}
        max={max}
        step={step}
        value={value || min}
        aria-label={label}
        aria-valuetext={format(value)}
        onChange={(e) => onChange(Number(e.target.value))}
        style={{ "--fill": `${pct}%` } as CSSProperties}
      />
      <div className="data mt-2 flex justify-between text-[11.5px] text-pencil">
        <span>{format(min)}</span>
        <span>{format(max)}</span>
      </div>
    </div>
  );
}

/** A number field with its unit inside. */
export function Amount({
  value,
  onChange,
  unit,
  label,
  id,
  placeholder,
  action,
}: {
  value: string;
  onChange: (v: string) => void;
  unit: string;
  label: string;
  id?: string;
  placeholder?: string;
  action?: ReactNode;
}) {
  return (
    <div className="amount">
      <input
        id={id}
        className="data"
        inputMode="decimal"
        value={value}
        placeholder={placeholder}
        aria-label={label}
        onChange={(e) => onChange(e.target.value.replace(/[^0-9.]/g, ""))}
      />
      {action}
      <span className="amount-unit">{unit}</span>
    </div>
  );
}

/** Two or more choices in one pill; the marker slides to the one picked. */
export function Segmented<T extends string>({
  value,
  options,
  onChange,
  label,
}: {
  value: T;
  options: readonly T[];
  onChange: (v: T) => void;
  label: string;
}) {
  const i = Math.max(0, options.indexOf(value));
  return (
    // A pair of pressed/unpressed buttons: there are no tab panels behind it, so it is not a tab list.
    <div className="segmented" role="group" aria-label={label} style={{ "--n": options.length, "--i": i } as CSSProperties}>
      <span className="segmented-marker" aria-hidden="true" />
      {options.map((o) => (
        <button key={o} type="button" aria-pressed={o === value} onClick={() => onChange(o)}>
          {o.charAt(0).toUpperCase() + o.slice(1)}
        </button>
      ))}
    </div>
  );
}

/** How much of a budget is spent, as a bar that fills in the quark colours. */
export function Meter({ used, total, label }: { used: number; total: number; label: string }) {
  const pct = total > 0 ? Math.min(100, (used / total) * 100) : 0;
  return (
    <div className="meter" role="meter" aria-label={label} aria-valuemin={0} aria-valuemax={total} aria-valuenow={used}>
      <span style={{ width: `${pct}%` }} />
    </div>
  );
}

/** What the vault holds, as one bar split by value. */
export function Allocation({ parts }: { parts: { name: string; value: number }[] }) {
  const shown = parts.filter((p) => p.value > 0);
  const sum = shown.reduce((s, p) => s + p.value, 0);
  if (!sum) return null;
  const colour = holdingColour;
  return (
    <div>
      <div className="flex h-2.5 w-full gap-[3px] overflow-hidden rounded-full">
        {shown.map((p) => (
          <span
            key={p.name}
            className="h-full rounded-full transition-[flex-grow] duration-700"
            style={{ flexGrow: p.value / sum, background: colour(p.name) }}
            title={`${p.name} ${((p.value / sum) * 100).toFixed(1)}%`}
          />
        ))}
      </div>
      <ul className="mt-3 flex flex-wrap gap-x-4 gap-y-1.5 text-[12.5px]">
        {shown.map((p) => (
          <li key={p.name} className="flex items-center gap-1.5">
            <span className="size-2 rounded-full" style={{ background: colour(p.name) }} />
            <span className="data font-semibold">{p.name}</span>
            <span className="data text-pencil">{((p.value / sum) * 100).toFixed(1)}%</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/**
 * A number that rolls to its new value instead of jumping: the vault total when a trade,
 * deposit or price change moves it. Shows the final value at once with reduced motion.
 */
export function useCountUp(target: number, ms = 900) {
  const [shown, setShown] = useState(0);
  const live = useRef(0);
  useEffect(() => {
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const start = performance.now();
    const a = live.current;
    let raf = 0;
    const step = (now: number) => {
      const k = still ? 1 : Math.min(1, (now - start) / ms);
      const e = 1 - Math.pow(1 - k, 3);
      live.current = a + (target - a) * e;
      setShown(live.current);
      if (k < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [target, ms]);
  return shown;
}
