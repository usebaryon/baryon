"use client";

import { useEffect, useRef, useState, type RefObject } from "react";

export type Baryon3DProps = {
  seed: string;
  /** 0 = three free quarks far apart, 1 = one bound baryon. Read every frame. */
  progress?: RefObject<number>;
  /** Index of the quark to bring forward (0 red, 1 green, 2 blue), or -1. Read every frame. */
  focus?: RefObject<number>;
  /** Pointer tilts the baryon. */
  interactive?: boolean;
  /** Ground colour behind the light (additive light needs an opaque ground). */
  background?: string;
  /** Moves the baryon off centre, as a fraction of the box: x on wide boxes, y on tall ones. */
  shiftX?: number;
  shiftY?: number;
  /** Scales the whole baryon (1 = the bag fills about 60% of the short side). */
  scale?: number;
  className?: string;
};

const STILL = "baryon-still"; // set for the visit once the moving scene proved too slow here

/**
 * Whether this device should get the still picture instead of the moving scene: data saver on, little
 * memory, a scene that already ran slowly this visit, or no graphics chip behind WebGL.
 */
function weak() {
  try {
    if (sessionStorage.getItem(STILL)) return true;
  } catch {
    // storage is blocked: judge by the device alone
  }
  const n = navigator as Navigator & { deviceMemory?: number; connection?: { saveData?: boolean } };
  if (n.connection?.saveData) return true;
  const mem = n.deviceMemory ?? 8;
  if (mem <= 2 || (mem <= 4 && (n.hardwareConcurrency || 8) <= 4)) return true;
  const gl = document.createElement("canvas").getContext("webgl2", { failIfMajorPerformanceCaveat: true });
  if (!gl) return true;
  gl.getExtension("WEBGL_lose_context")?.loseContext();
  return false;
}

/** A turn for the still picture, from the seed, so two vaults on the same page do not look alike. */
const turn = (seed: string) => (seed === "baryon" ? 0 : [...seed.toLowerCase()].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7) % 360);

/**
 * A vault's face: three colour-charged quarks in one bag, bound by flowing gluon strings.
 * Everything that moves runs in shaders; the CPU only places three points a frame.
 * Orbits, tilt and pace come from the seed (a vault address), so every vault looks its own.
 */
export function Baryon3D({ seed, progress, focus, interactive = true, background = "#0e1218", shiftX = 0, shiftY = 0, scale = 1, className = "h-full w-full" }: Baryon3DProps) {
  const host = useRef<HTMLDivElement>(null);
  const [still, setStill] = useState(false);

  useEffect(() => {
    const el = host.current!;
    // where the placeholder light sits: the same framing as the scene
    // (a host that frames itself in CSS, like the hero, already has it from the first paint)
    if (!el.classList.contains("hero-frame")) {
      el.style.setProperty("--sx", String(shiftX));
      el.style.setProperty("--sy", String(shiftY));
      el.style.setProperty("--sc", String(scale));
    }
    let stop: (() => void) | null = null;
    let gone = false;
    // three.js comes in its own chunk once the page has loaded and the main thread is quiet,
    // so text and buttons answer first; the placeholder light covers the wait
    const start = () => {
      if (gone) return;
      if (weak()) {
        setStill(true);
        return;
      }
      void import("./baryon-scene").then(({ mountBaryon }) => {
        if (gone) return;
        const onSlow = () => {
          try {
            sessionStorage.setItem(STILL, "1");
          } catch {
            // the next page simply measures again
          }
          stop?.();
          stop = null;
          setStill(true);
        };
        stop = mountBaryon(el, { seed, progress, focus, interactive, background, shiftX, shiftY, scale, onSlow });
      });
    };
    let idle = 0;
    let timer = 0;
    const kick = () => {
      // Safari has no requestIdleCallback
      if (typeof requestIdleCallback === "function") idle = requestIdleCallback(start, { timeout: 1200 });
      else timer = setTimeout(start, 150) as unknown as number;
    };
    if (document.readyState === "complete") kick();
    else window.addEventListener("load", kick, { once: true });
    return () => {
      gone = true;
      window.removeEventListener("load", kick);
      if (idle) cancelIdleCallback(idle);
      clearTimeout(timer);
      stop?.();
    };
  }, [seed, progress, focus, interactive, background, shiftX, shiftY, scale]);

  // Placeholder light where the quarks will be, shown from the first paint until the scene fades in.
  return (
    <div ref={host} className={`baryon-host ${className}`}>
      <span className="baryon-ph" aria-hidden="true">
        <i />
        <i />
        <i />
      </span>
      {still ? (
        // eslint-disable-next-line @next/next/no-img-element -- one fixed file, already sized for this use
        <img
          src="/baryon-still.webp"
          alt=""
          width={1000}
          height={1000}
          decoding="async"
          className="baryon-still"
          style={{ rotate: `${turn(seed)}deg` }}
          onLoad={(e) => {
            const h = e.currentTarget.parentElement;
            if (h) h.dataset.live = "";
          }}
        />
      ) : null}
    </div>
  );
}
