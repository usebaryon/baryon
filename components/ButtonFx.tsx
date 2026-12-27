"use client";

import { useEffect } from "react";

/** Elements that track the pointer: buttons light up under it, cards along their edge. */
const LIT = ".btn, .spot, .sheet";
/** Buttons that lean a little towards the pointer. */
const PULL = ".btn-quark, .btn-ink.has-go, [data-magnetic]";
const COLOURS = ["#ff3d6c", "#22c47f", "#4d78ff"];

/**
 * Bubble-chamber tracks: three dotted spirals, one per quark colour, curling away from (x, y)
 * the way charged particles curl in a magnetic field. Drawn in a layer clipped to the button.
 */
function tracks(el: HTMLElement, x: number, y: number) {
  const r = el.getBoundingClientRect();
  const layer = document.createElement("span");
  layer.className = "trk-layer";
  layer.setAttribute("aria-hidden", "true");
  Object.assign(layer.style, {
    left: `${r.left}px`,
    top: `${r.top}px`,
    width: `${r.width}px`,
    height: `${r.height}px`,
    borderRadius: getComputedStyle(el).borderRadius,
  });
  const ox = x - r.left;
  const oy = y - r.top;
  const reach = Math.max(r.width, r.height) * 0.42;
  const start = Math.random() * Math.PI * 2;
  COLOURS.forEach((c, k) => {
    const spin = k === 1 ? -1 : 1; // the middle one carries the opposite charge
    const a0 = start + (k * Math.PI * 2) / 3;
    for (let i = 1; i <= 9; i++) {
      const t = i / 9;
      const a = a0 + spin * t * 2.4;
      const rad = reach * (0.18 + t * 0.82);
      const dot = document.createElement("span");
      dot.className = "trk";
      dot.style.setProperty("--c", c);
      dot.style.left = `${ox + Math.cos(a) * rad}px`;
      dot.style.top = `${oy + Math.sin(a) * rad * 0.8}px`;
      layer.appendChild(dot);
      dot.animate(
        [
          { opacity: 0, transform: "scale(0.3)", easing: "cubic-bezier(0.16, 1, 0.3, 1)" },
          { opacity: 1 - t * 0.4, transform: "scale(1)", offset: 0.18, easing: "ease-in" },
          { opacity: 0, transform: "scale(0.7)" },
        ],
        { duration: 700, delay: i * 24, fill: "both" },
      );
    }
  });
  document.body.appendChild(layer);
  window.setTimeout(() => layer.remove(), 1000);
}

/** Pointer light, magnetic pull and press tracks for every button on the page. One set of listeners. */
export function ButtonFx() {
  useEffect(() => {
    const fine = window.matchMedia("(hover: hover) and (pointer: fine)");
    const still = window.matchMedia("(prefers-reduced-motion: reduce)");
    let cur: HTMLElement | null = null;
    let last: PointerEvent | null = null;
    let frame = 0;

    const release = (el: HTMLElement) => {
      el.style.removeProperty("--tx");
      el.style.removeProperty("--ty");
    };
    const apply = () => {
      frame = 0;
      const e = last;
      if (!e) return;
      const el = (e.target as Element | null)?.closest?.(LIT) as HTMLElement | null;
      if (cur && cur !== el && !cur.contains(el)) release(cur);
      if (!el) {
        cur = null;
        return;
      }
      // the innermost lit element wins; a button inside a card also lights the card
      const card = el.parentElement?.closest(".spot, .sheet") as HTMLElement | null;
      for (const t of card ? [el, card] : [el]) {
        const r = t.getBoundingClientRect();
        t.style.setProperty("--mx", `${e.clientX - r.left}px`);
        t.style.setProperty("--my", `${e.clientY - r.top}px`);
      }
      cur = el;
      if (!still.matches && el.matches(PULL)) {
        const r = el.getBoundingClientRect();
        const dx = (e.clientX - r.left) / r.width - 0.5;
        const dy = (e.clientY - r.top) / r.height - 0.5;
        el.style.setProperty("--tx", `${(dx * 8).toFixed(2)}px`);
        el.style.setProperty("--ty", `${(dy * 6).toFixed(2)}px`);
      }
    };
    const move = (e: PointerEvent) => {
      if (e.pointerType !== "mouse" || !fine.matches) return;
      last = e;
      if (!frame) frame = requestAnimationFrame(apply);
    };
    const out = (e: PointerEvent) => {
      if (cur && !cur.contains(e.relatedTarget as Node | null)) {
        release(cur);
        cur = null;
      }
    };
    const down = (e: PointerEvent) => {
      if (still.matches || e.button !== 0) return;
      const el = (e.target as Element | null)?.closest?.(".btn") as HTMLElement | null;
      if (!el || (el as HTMLButtonElement).disabled || el.getAttribute("aria-disabled") === "true") return;
      tracks(el, e.clientX, e.clientY);
    };
    // Enter or Space on a focused button: the tracks start from its centre
    const click = (e: MouseEvent) => {
      if (still.matches || e.detail !== 0) return;
      const el = (e.target as Element | null)?.closest?.(".btn") as HTMLElement | null;
      if (!el) return;
      const r = el.getBoundingClientRect();
      tracks(el, r.left + r.width / 2, r.top + r.height / 2);
    };

    document.addEventListener("pointermove", move, { passive: true });
    document.addEventListener("pointerout", out, { passive: true });
    document.addEventListener("pointerdown", down, { passive: true });
    document.addEventListener("click", click, true);
    return () => {
      cancelAnimationFrame(frame);
      document.removeEventListener("pointermove", move);
      document.removeEventListener("pointerout", out);
      document.removeEventListener("pointerdown", down);
      document.removeEventListener("click", click, true);
    };
  }, []);
  return null;
}
