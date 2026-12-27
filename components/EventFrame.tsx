"use client";

import { useEffect, useRef, useState } from "react";
import { publicClient } from "@/lib/chain";

type Bubble = { x: number; y: number; r: number };
type Track = { color: string; bubbles: Bubble[] };

const QUARKS = ["#ff3d6c", "#22c47f", "#3d6cff"]; // brighter than the print colours: they are light on film

function rand(seed: number) {
  let s = seed >>> 0 || 1;
  return () => {
    s ^= s << 13;
    s ^= s >>> 17;
    s ^= s << 5;
    return (s >>> 0) / 4294967296;
  };
}

/** Lays bubbles along a path at an even spacing, with the small sideways scatter of a real track. */
function bubblesAlong(pts: [number, number][], rnd: () => number, gap: number, size: number): Bubble[] {
  const out: Bubble[] = [];
  let carry = 0;
  for (let i = 1; i < pts.length; i++) {
    const [x0, y0] = pts[i - 1];
    const [x1, y1] = pts[i];
    const len = Math.hypot(x1 - x0, y1 - y0);
    let d = carry;
    while (d < len) {
      const t = d / len;
      const nx = -(y1 - y0) / len;
      const ny = (x1 - x0) / len;
      const off = (rnd() - 0.5) * size * 0.9;
      out.push({ x: x0 + (x1 - x0) * t + nx * off, y: y0 + (y1 - y0) * t + ny * off, r: size * (0.55 + rnd() * 0.5) });
      d += gap * (0.7 + rnd() * 0.6);
    }
    carry = d - len;
  }
  return out;
}

function buildEvent(w: number, h: number, seed: number) {
  const rnd = rand(seed);
  const cx = w * (w > 640 ? 0.6 : 0.5);
  const cy = h * 0.5;
  const R = Math.hypot(w, h) * 0.46;
  const unit = Math.min(w, h);

  // Background: long, gently curved tracks crossing the whole frame, plus grain.
  const bg = document.createElement("canvas");
  bg.width = w;
  bg.height = h;
  const g = bg.getContext("2d")!;
  for (let i = 0; i < w * h * 0.0009; i++) {
    g.fillStyle = `rgba(216,222,226,${0.03 + rnd() * 0.06})`;
    g.fillRect(rnd() * w, rnd() * h, 1, 1);
  }
  const strays = 9 + Math.floor(rnd() * 6);
  for (let i = 0; i < strays; i++) {
    const y0 = rnd() * h;
    const bend = (rnd() - 0.5) * h * 0.6;
    const pts: [number, number][] = [];
    for (let s = 0; s <= 60; s++) {
      const t = s / 60;
      pts.push([t * w, y0 + bend * t * t + (rnd() - 0.5) * 0.4]);
    }
    for (const b of bubblesAlong(pts, rnd, 5.5, 1.1)) {
      g.fillStyle = "rgba(200,210,216,0.16)";
      g.beginPath();
      g.arc(b.x, b.y, b.r, 0, Math.PI * 2);
      g.fill();
    }
  }

  // The event: three charged tracks lose energy and curl in towards one vertex.
  const base = rnd() * Math.PI * 2;
  const dir = rnd() > 0.5 ? 1 : -1;
  const tracks: Track[] = QUARKS.map((color, k) => {
    const a0 = base + (k * Math.PI * 2) / 3 + (rnd() - 0.5) * 0.5;
    const turns = 1.45 + rnd() * 0.6;
    const pts: [number, number][] = [];
    for (let s = 0; s <= 700; s++) {
      const t = s / 700;
      const r = R * Math.pow(1 - t, 1.6) + unit * 0.01;
      const a = a0 + dir * t * turns * Math.PI * 2;
      pts.push([cx + r * Math.cos(a), cy + r * Math.sin(a) * 0.92]);
    }
    const main = bubblesAlong(pts, rnd, 3.1, 1.7);
    // a couple of delta rays: tiny tight curls knocked off the main track
    const deltas: Bubble[] = [];
    for (let d = 0; d < 2; d++) {
      const at = pts[60 + Math.floor(rnd() * 200)];
      const rr = unit * (0.012 + rnd() * 0.02);
      const ph = rnd() * Math.PI * 2;
      const curl: [number, number][] = [];
      for (let s = 0; s <= 50; s++) {
        const t = s / 50;
        const r = rr * (1 - t * 0.7);
        curl.push([at[0] + rr * Math.cos(ph) + r * Math.cos(ph + Math.PI + t * 9), at[1] + rr * Math.sin(ph) + r * Math.sin(ph + Math.PI + t * 9)]);
      }
      deltas.push(...bubblesAlong(curl, rnd, 2.4, 0.9));
    }
    return { color, bubbles: [...main, ...deltas.map((b) => ({ ...b, r: b.r * 0.8 }))] };
  });
  return { bg, tracks, cx, cy, unit };
}

export function EventFrame({ className = "" }: { className?: string }) {
  const wrap = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const [block, setBlock] = useState<bigint | null>(null);

  useEffect(() => {
    let live = true;
    const tick = () => publicClient.getBlockNumber().then((b) => live && setBlock(b)).catch(() => {});
    tick();
    const id = setInterval(tick, 9000);
    return () => {
      live = false;
      clearInterval(id);
    };
  }, []);

  useEffect(() => {
    const el = canvas.current!;
    const ctx = el.getContext("2d")!;
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let raf = 0;
    let ev: ReturnType<typeof buildEvent> | null = null;
    let start = 0;
    let seed = (Date.now() & 0xffff) + 7;
    let w = 0;
    let h = 0;
    let onScreen = false;

    const DRAW = 2600;
    const HOLD = 6400;
    const FADE = 700;

    const fresh = () => {
      seed += 7919;
      ev = buildEvent(w, h, seed);
      start = performance.now();
    };

    const frame = (now: number) => {
      if (!ev) return;
      const dpr = el.width / w;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.globalCompositeOperation = "source-over";
      ctx.clearRect(0, 0, w, h);
      const el2 = still ? DRAW + 1 : now - start;
      const p = Math.min(1, el2 / DRAW);
      const eased = 1 - Math.pow(1 - p, 2.2);
      const fade = el2 > DRAW + HOLD ? Math.max(0, 1 - (el2 - DRAW - HOLD) / FADE) : 1;

      ctx.globalAlpha = 1;
      ctx.drawImage(ev.bg, 0, 0, w, h);
      ctx.globalAlpha = fade;
      ctx.globalCompositeOperation = "lighter";
      for (const t of ev.tracks) {
        const n = Math.floor(t.bubbles.length * eased);
        ctx.fillStyle = t.color;
        for (let i = 0; i < n; i++) {
          const b = t.bubbles[i];
          ctx.beginPath();
          ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      // where the three meet, their light adds up to white
      if (p > 0.82) {
        const k = Math.min(1, (p - 0.82) / 0.18);
        const rad = ev.unit * 0.09;
        const glow = ctx.createRadialGradient(ev.cx, ev.cy, 0, ev.cx, ev.cy, rad);
        glow.addColorStop(0, `rgba(255,255,255,${0.95 * k})`);
        glow.addColorStop(0.18, `rgba(255,255,255,${0.55 * k})`);
        glow.addColorStop(1, "rgba(255,255,255,0)");
        ctx.fillStyle = glow;
        ctx.beginPath();
        ctx.arc(ev.cx, ev.cy, rad, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
      if (still) return;
      if (el2 > DRAW + HOLD + FADE) fresh();
      if (onScreen) raf = requestAnimationFrame(frame);
    };

    const size = () => {
      if (!wrap.current) return; // unmounted between the resize and this call
      const r = wrap.current.getBoundingClientRect();
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      w = Math.max(1, Math.round(r.width));
      h = Math.max(1, Math.round(r.height));
      el.width = w * dpr;
      el.height = h * dpr;
      cancelAnimationFrame(raf);
      ev = null;
      if (onScreen) {
        fresh();
        raf = requestAnimationFrame(frame);
      }
    };

    const ro = new ResizeObserver(size);
    ro.observe(wrap.current!);
    // Nothing is built or drawn until the frame is near the screen, and drawing stops once it leaves.
    const io = new IntersectionObserver(
      ([e]) => {
        onScreen = e.isIntersecting;
        cancelAnimationFrame(raf);
        if (!onScreen || !w) return;
        if (!ev) fresh();
        raf = requestAnimationFrame(frame);
      },
      { rootMargin: "200px 0px" },
    );
    io.observe(wrap.current!);
    const vis = () => {
      cancelAnimationFrame(raf);
      if (!document.hidden && !still && onScreen && ev) raf = requestAnimationFrame(frame);
    };
    document.addEventListener("visibilitychange", vis);
    return () => {
      io.disconnect();
      ro.disconnect();
      cancelAnimationFrame(raf);
      document.removeEventListener("visibilitychange", vis);
    };
  }, []);

  return (
    <figure className={`film fiducials overflow-hidden ${className}`}>
      <div ref={wrap} className="absolute inset-0">
        <canvas ref={canvas} className="block h-full w-full" aria-hidden="true" />
      </div>
      <div className="pointer-events-none absolute inset-0 bg-[linear-gradient(180deg,rgba(14,17,20,0.85)_0%,rgba(14,17,20,0)_22%,rgba(14,17,20,0)_78%,rgba(14,17,20,0.85)_100%)]" />
      <div className="pointer-events-none absolute left-9 top-7 flex flex-col gap-1">
        <span className="label">Robinhood Chain · block</span>
        <span className="data text-[13px] text-[#d8dee2]">{block === null ? "reading…" : block.toLocaleString("en-US")}</span>
      </div>
      <figcaption className="absolute inset-x-9 bottom-7 flex flex-wrap items-center gap-x-5 gap-y-1.5">
        <span className="label flex items-center gap-2"><i className="dot q-r" />Researcher</span>
        <span className="label flex items-center gap-2"><i className="dot q-g" />Trader</span>
        <span className="label flex items-center gap-2"><i className="dot q-b" />Saver</span>
        <span className="label flex items-center gap-2"><i className="dot" style={{ background: "#fff" }} />Your vault</span>
      </figcaption>
    </figure>
  );
}
