"use client";

import { useEffect, useSyncExternalStore } from "react";

type InstallEvent = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: "accepted" | "dismissed" }> };

// the browser's install offer arrives once, at any time; kept here so any button can use it
let offer: InstallEvent | null = null;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());
if (typeof window !== "undefined") {
  window.addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault();
    offer = e as InstallEvent;
    emit();
  });
  window.addEventListener("appinstalled", () => {
    offer = null;
    emit();
  });
}
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};

type Mode = "prompt" | "ios" | null;
function mode(): Mode {
  if (window.matchMedia("(display-mode: standalone)").matches) return null;
  if (offer) return "prompt";
  // Safari on iPhone and iPad has no install offer: the page says where the menu item is instead
  const ua = navigator.userAgent;
  const ios = /iPhone|iPad|iPod/.test(ua) || (ua.includes("Macintosh") && navigator.maxTouchPoints > 1);
  return ios && /Safari/.test(ua) && !/CriOS|FxiOS|EdgiOS/.test(ua) ? "ios" : null;
}

/** Registers the service worker in production builds. Dev servers stay without one, so nothing stale is served. */
export function RegisterSw() {
  useEffect(() => {
    if (process.env.NODE_ENV !== "production" || !("serviceWorker" in navigator)) return;
    const go = () => navigator.serviceWorker.register("/sw.js").catch(() => {});
    if (document.readyState === "complete") go();
    else window.addEventListener("load", go, { once: true });
  }, []);
  return null;
}

/** "Install the app" where the browser offers it; on iPhone Safari, where the menu item is. Nothing otherwise. */
export function InstallApp({ className = "", tone = "dark" }: { className?: string; tone?: "dark" | "light" }) {
  const m = useSyncExternalStore(subscribe, mode, () => null);
  if (!m) return null;
  if (m === "ios") {
    return <p className={`text-[13px] ${tone === "dark" ? "text-mist" : "text-pencil"} ${className}`}>Install it: tap Share, then Add to Home Screen.</p>;
  }
  return (
    <button
      type="button"
      className={`install-app ${tone === "light" ? "is-light" : ""} ${className}`}
      onClick={async () => {
        const e = offer;
        if (!e) return;
        await e.prompt();
        await e.userChoice.catch(() => null);
        offer = null;
        emit();
      }}
    >
      <svg viewBox="0 0 20 20" width="16" height="16" aria-hidden="true">
        <rect x="5" y="2" width="10" height="16" rx="2.5" fill="none" stroke="currentColor" strokeWidth="1.5" />
        <path d="M10 6.5v5.5m0 0l-2.2-2.2M10 12l2.2-2.2" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
      Install the app
    </button>
  );
}
