"use client";

import { useId, useRef } from "react";
import { Mark } from "../Mark";

/**
 * $BARYON as a struck coin: a graphite face with engraved rings and the mark at the core, a rim lit
 * by the three quark colours. It tilts toward the pointer and catches the light where the pointer is.
 * Before launch the face says so instead of naming a price.
 */
export function Medallion({ live, size = 320 }: { live: boolean; size?: number }) {
  const ref = useRef<HTMLDivElement>(null);
  const id = useId().replace(/:/g, "");
  const move = (e: React.PointerEvent) => {
    if (e.pointerType !== "mouse") return;
    const el = ref.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    const x = (e.clientX - r.left) / r.width - 0.5;
    const y = (e.clientY - r.top) / r.height - 0.5;
    el.style.setProperty("--rx", `${(-y * 22).toFixed(2)}deg`);
    el.style.setProperty("--ry", `${(x * 26).toFixed(2)}deg`);
    el.style.setProperty("--lx", `${((x + 0.5) * 100).toFixed(1)}%`);
    el.style.setProperty("--ly", `${((y + 0.5) * 100).toFixed(1)}%`);
    el.dataset.held = "";
  };
  const leave = () => {
    const el = ref.current;
    if (!el) return;
    el.style.removeProperty("--rx");
    el.style.removeProperty("--ry");
    delete el.dataset.held;
  };
  return (
    <div className="medal-stage" onPointerMove={move} onPointerLeave={leave} style={{ ["--size" as string]: `${size}px` }}>
      <div ref={ref} className="medal" data-live={live || undefined}>
        <div className="medal-edge" aria-hidden="true" />
        <div className="medal-rim" aria-hidden="true" />
        <div className="medal-face">
          <svg className="medal-ring" viewBox="0 0 200 200" aria-hidden="true">
            <defs>
              <path id={`${id}-top`} d="M 28 100 A 72 72 0 0 1 172 100" />
              <path id={`${id}-bottom`} d="M 22 100 A 78 78 0 0 0 178 100" />
            </defs>
            <text className="medal-type">
              <textPath href={`#${id}-top`} startOffset="50%" textAnchor="middle">
                THREE QUARKS · ONE VAULT
              </textPath>
            </text>
            <text className="medal-type">
              <textPath href={`#${id}-bottom`} startOffset="50%" textAnchor="middle">
                ROBINHOOD CHAIN · PONS
              </textPath>
            </text>
          </svg>
          <span className="medal-core">
            <Mark size={Math.round(size * 0.3)} core="#ffffff" className="medal-mark" />
            <span className="medal-ticker">$BARYON</span>
          </span>
          {!live ? <span className="medal-badge">Not live yet</span> : null}
        </div>
        <div className="medal-shine" aria-hidden="true" />
      </div>
      <span className="medal-shadow" aria-hidden="true" />
    </div>
  );
}
