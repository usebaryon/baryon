"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { Baryon3D } from "./Baryon3D";
import { Go, Lbl, Nudge } from "./Btn";

export type AgentCard = {
  q: "q-r" | "q-g" | "q-b";
  name: string;
  when: string;
  what: string;
  sample: string;
};

/** Where each chapter sits on the hero's scroll, as [start, end] of 0..1. */
const SPANS: [number, number][] = [
  [0, 0.17], // intro
  [0.2, 0.38], // Researcher
  [0.41, 0.59], // Trader
  [0.62, 0.8], // Saver
  [0.84, 1.01], // your vault
];
/** Scroll positions where the next chapter takes over (midway between spans). */
const SWITCH = [0.185, 0.395, 0.605, 0.82];

type Frame = { shiftX: number; shiftY: number; scale: number };
const FRAMES: Record<string, Frame> = {
  wide: { shiftX: 0.22, shiftY: 0, scale: 0.86 },
  squarish: { shiftX: 0.24, shiftY: 0, scale: 0.74 },
  tablet: { shiftX: 0, shiftY: -0.24, scale: 0.85 },
  phone: { shiftX: 0, shiftY: -0.3, scale: 0.78 },
  shortPhone: { shiftX: 0, shiftY: -0.28, scale: 0.78 },
};
/** Beside the text on wide screens, above it on narrow ones. Mirrored by `.hero-frame` in globals.css. */
function frameFor(w: number, h: number): Frame {
  if (w >= 1024) return w / h > 1.5 ? FRAMES.wide : FRAMES.squarish;
  if (w >= 640) return FRAMES.tablet;
  return h > 700 ? FRAMES.phone : FRAMES.shortPhone;
}

/**
 * The landing hero, told by the baryon itself. The stage stays pinned while you scroll:
 * the quarks bind as the page opens, then each agent comes forward in turn,
 * and at the end all three shine together as your vault.
 * One passive scroll listener; it sets the chapter and two refs the 3D scene reads each frame.
 */
export function HeroStory({ agents }: { agents: AgentCard[] }) {
  const section = useRef<HTMLElement>(null);
  const progress = useRef(0);
  const focus = useRef(-1);
  const [chapter, setChapter] = useState(0);
  const [frame, setFrame] = useState(() =>
    typeof window === "undefined"
      ? FRAMES.wide
      : frameFor(window.innerWidth, window.innerHeight),
  );

  // Frame the baryon for the screen: beside the text on wide screens, above it on narrow ones.
  useEffect(() => {
    const fit = () => {
      const next = frameFor(window.innerWidth, window.innerHeight);
      setFrame((f) =>
        f.shiftX === next.shiftX &&
        f.shiftY === next.shiftY &&
        f.scale === next.scale
          ? f
          : next,
      );
    };
    fit();
    window.addEventListener("resize", fit);
    return () => window.removeEventListener("resize", fit);
  }, []);

  useEffect(() => {
    // The quarks fly in once the page has opened.
    let ready = false;
    let raf = 0;
    const measure = () => {
      raf = 0;
      const s = section.current;
      if (!s) return;
      const r = s.getBoundingClientRect();
      const run = Math.max(1, r.height - window.innerHeight);
      const p = Math.min(1, Math.max(0, -r.top / run));

      // One chapter at a time: crossing a switch point plays the outgoing text out, then the next one in.
      const active = SWITCH.filter((x) => p >= x).length;

      // Agents chapters: the baryon loosens so each quark can come forward; it binds again for the vault.
      if (ready) progress.current = active >= 1 && active <= 3 ? 0.72 : 1;
      focus.current = active >= 1 && active <= 3 ? active - 1 : -1;
      setChapter((c) => (c === active ? c : active));
    };
    const onScroll = () => {
      if (!raf) raf = requestAnimationFrame(measure);
    };
    measure();
    const t = window.setTimeout(() => {
      ready = true;
      measure();
    }, 60);
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    return () => {
      window.clearTimeout(t);
      cancelAnimationFrame(raf);
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
    };
  }, []);

  const jump = (i: number) => {
    const s = section.current;
    if (!s) return;
    const run = s.offsetHeight - window.innerHeight;
    const [a, b] = SPANS[i];
    window.scrollTo({
      top: s.offsetTop + run * (i === 0 ? 0 : (a + b) / 2),
      behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth",
    });
  };

  const chip =
    "rounded-2xl border border-white/10 bg-white/[0.04] px-4 py-3 backdrop-blur-md";

  return (
    <section
      ref={section}
      className="on-dark relative h-[520svh] bg-void text-white"
      aria-label="Three agents, one vault"
    >
      <div className="sticky top-0 h-svh overflow-hidden">
        <Baryon3D
          seed="baryon"
          progress={progress}
          focus={focus}
          background="#07090c"
          {...frame}
          className="hero-frame absolute inset-0"
        />

        {/* light falls off toward the text; keeps contrast without a box */}
        <div
          className="pointer-events-none absolute inset-0 bg-[linear-gradient(to_top,#07090c_0%,rgb(7_9_12/0.85)_32%,rgb(7_9_12/0)_62%)] lg:bg-[linear-gradient(to_right,rgb(7_9_12/0.92)_0%,rgb(7_9_12/0.55)_36%,rgb(7_9_12/0)_58%)]"
          aria-hidden="true"
        />

        <div className="relative mx-auto flex h-full w-full max-w-[1320px] items-end px-5 pb-[max(2.25rem,env(safe-area-inset-bottom))] sm:px-8 lg:items-center lg:pb-0">
          <div className="grid w-full max-w-[640px] items-end lg:-mt-6 lg:items-center">
            {/* intro */}
            <div className="story" data-on={chapter === 0 || undefined}>
              <div className="hidden sm:block">
                <p
                  className="st hero-line eyebrow !text-mist"
                  style={{ ["--i" as string]: 0 }}
                >
                  Tokenized US stocks · Robinhood Chain
                </p>
              </div>
              <h1 className="display mt-4 text-[clamp(40px,6.2vw,92px)] sm:mt-5">
                <span
                  className="st hero-line"
                  style={{ animationDelay: "120ms", ["--i" as string]: 1 }}
                >
                  Three agents run your stock vault.
                </span>{" "}
                <span
                  className="st hero-line text-white/45"
                  style={{ animationDelay: "260ms", ["--i" as string]: 2 }}
                >
                  Only you can empty it.
                </span>
              </h1>
              <p
                className="st lede load-in mt-5 max-w-[34rem] text-mist sm:mt-6"
                style={{ animationDelay: "420ms", ["--i" as string]: 3 }}
              >
                A Researcher, a Trader and a Saver buy and sell inside a vault
                you own, within limits you set on-chain.
              </p>
              <div
                className="st load-in mt-8 flex flex-wrap gap-3"
                style={{ animationDelay: "540ms", ["--i" as string]: 4 }}
              >
                <Link href="/app" className="btn btn-quark">
                  <Lbl>Open a vault</Lbl>
                  <Go />
                </Link>
                <Link href="/brief" className="btn btn-ghost">
                  <Lbl>Read today&apos;s brief</Lbl>
                  <Nudge />
                </Link>
              </div>
            </div>

            {/* the three agents */}
            {agents.map((a, i) => (
              <div
                key={a.name}
                className={`story ${a.q}`}
                data-on={chapter === i + 1 || undefined}
              >
                <p
                  className="st flex items-center gap-2.5 text-[14px] font-semibold text-[var(--ql)]"
                  style={{ ["--i" as string]: 0 }}
                >
                  <i className="dot" />
                  {a.when}
                </p>
                <h2
                  className="st display mt-3 text-[clamp(52px,7.5vw,112px)]"
                  style={{ ["--i" as string]: 1 }}
                >
                  {a.name}
                </h2>
                <p
                  className="st lede mt-4 max-w-[32rem] text-mist"
                  style={{ ["--i" as string]: 2 }}
                >
                  {a.what}
                </p>
                <p
                  className={`st ${chip} data mt-6 max-w-[32rem] text-[13px] leading-relaxed text-white/85`}
                  style={{ ["--i" as string]: 3 }}
                >
                  {a.sample}
                </p>
              </div>
            ))}

            {/* the vault */}
            <div className="story" data-on={chapter === 4 || undefined}>
              <p
                className="st flex items-center gap-2.5 text-[14px] font-semibold text-white/80"
                style={{ ["--i" as string]: 0 }}
              >
                <i
                  className="dot"
                  style={{ background: "#fff", boxShadow: "0 0 14px #fff" }}
                />
                Where the three meet
              </p>
              <h2
                className="st display mt-3 text-[clamp(52px,7.5vw,112px)]"
                style={{ ["--i" as string]: 1 }}
              >
                Your vault.
              </h2>
              <p
                className="st lede mt-4 max-w-[32rem] text-mist"
                style={{ ["--i" as string]: 2 }}
              >
                One contract you own. The agents trade inside it, inside your
                limits. Only your wallet can take anything out.
              </p>
              <div
                className="st mt-8 flex flex-wrap gap-3"
                style={{ ["--i" as string]: 3 }}
              >
                <Link href="/app" className="btn btn-quark">
                  <Lbl>Open a vault</Lbl>
                  <Go />
                </Link>
                <Link href="/docs" className="btn btn-ghost">
                  <Lbl>How it works</Lbl>
                  <Nudge />
                </Link>
              </div>
            </div>
          </div>
        </div>

        {/* chapter rail: which part of the baryon you are looking at */}
        <nav
          className="absolute right-4 top-1/2 hidden -translate-y-1/2 flex-col gap-3 sm:flex lg:right-8"
          aria-label="Hero chapters"
        >
          {[
            ["Intro", "bg-white/70"],
            ["Researcher", "bg-l-r"],
            ["Trader", "bg-l-g"],
            ["Saver", "bg-l-b"],
            ["Your vault", "bg-white"],
          ].map(([name, color], i) => (
            <button
              key={name}
              type="button"
              onClick={() => jump(i)}
              className="group flex items-center justify-end gap-3 py-1"
              aria-label={`Go to ${name}`}
              aria-current={chapter === i ? "step" : undefined}
            >
              <span
                className={`text-[12px] font-medium text-white/70 transition-opacity duration-300 ${chapter === i ? "opacity-100" : "opacity-0 group-hover:opacity-100"}`}
              >
                {name}
              </span>
              <span
                className={`block h-2 rounded-full transition-all duration-500 ${color} ${chapter === i ? "w-6 opacity-100" : "w-2 opacity-35 group-hover:opacity-80"}`}
              />
            </button>
          ))}
        </nav>
      </div>
    </section>
  );
}
