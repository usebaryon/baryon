"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Lbl } from "./Btn";
import { Mark } from "./Mark";
import { InstallApp } from "./Pwa";

import { SocialGlyph, SocialIcons } from "./Social";
import { SOCIALS } from "@/lib/social";

const LINKS: [string, string][] = [
  ["/demo", "Practice"],
  ["/brief", "Brief"],
  ["/docs", "How it works"],
  ["/token", "$BARYON"],
];

const useIsoLayoutEffect = typeof window === "undefined" ? useEffect : useLayoutEffect;

/**
 * The navigation floats above the page. At the top it is just the mark and the links;
 * once you scroll it gathers into a glass pill, takes the colour of whatever is under it
 * (chamber or paper), steps aside while you read down and comes back when you scroll up.
 */
export function Nav() {
  const path = usePathname();
  const [scrolled, setScrolled] = useState(false);
  const [hidden, setHidden] = useState(false);
  const [dark, setDark] = useState(true);
  const [open, setOpen] = useState(false);
  const bar = useRef<HTMLDivElement>(null);
  const links = useRef<HTMLDivElement>(null);
  const toggleRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const [pill, setPill] = useState<{ x: number; w: number; on: boolean }>({ x: 0, w: 0, on: false });

  // Which surface is under the bar decides its colours.
  useIsoLayoutEffect(() => {
    let raf = 0;
    let lastY = window.scrollY;
    const read = () => {
      raf = 0;
      const y = window.scrollY;
      setScrolled(y > 16);
      if (Math.abs(y - lastY) > 6) {
        setHidden(y > lastY && y > 240);
        lastY = y;
      }
      // Read the surface at the bar's resting place, not where it is mid-slide.
      const probe = document.elementsFromPoint(window.innerWidth / 2, 36).find((el) => !el.closest("header"));
      setDark(!!probe?.closest(".on-dark"));
    };
    const onScroll = () => {
      if (!raf) raf = requestAnimationFrame(read);
    };
    read();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
    };
  }, [path]);

  // The menu closes on Escape or when a link in it is used, and the page behind it does not scroll.
  // While it is open, the keyboard stays inside it: focus moves to its first link, Tab cycles through
  // the menu and its close button, and closing hands focus back to the button that opened it.
  useEffect(() => {
    if (!open) return;
    const toggle = toggleRef.current;
    const focusables = () => [toggle, ...Array.from(menuRef.current?.querySelectorAll<HTMLElement>("a[href]") ?? [])].filter(Boolean) as HTMLElement[];
    const first = window.setTimeout(() => focusables()[1]?.focus(), 60);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpen(false);
        toggle?.focus();
        return;
      }
      if (e.key !== "Tab") return;
      const list = focusables();
      const at = list.indexOf(document.activeElement as HTMLElement);
      const next = e.shiftKey ? (at <= 0 ? list.length - 1 : at - 1) : at === -1 || at === list.length - 1 ? 0 : at + 1;
      e.preventDefault();
      list[next]?.focus();
    };
    const prev = document.documentElement.style.overflow;
    document.documentElement.style.overflow = "hidden";
    window.addEventListener("keydown", onKey);
    return () => {
      window.clearTimeout(first);
      document.documentElement.style.overflow = prev;
      window.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const glide = (el: HTMLElement | null) => {
    const box = links.current;
    if (!el || !box) return setPill((p) => ({ ...p, on: false }));
    const a = el.getBoundingClientRect();
    const b = box.getBoundingClientRect();
    setPill({ x: a.left - b.left, w: a.width, on: true });
  };

  const tone = open ? "dark" : dark ? "dark" : "light";
  const ink = tone === "dark" ? "text-white" : "text-graphite";

  return (
    <>
      <header
        className={`fixed inset-x-0 top-0 z-50 transition-transform duration-500 [transition-timing-function:var(--ease-out)] ${
          hidden && !open ? "-translate-y-[130%]" : ""
        }`}
      >
        <div className="mx-auto w-full max-w-[1320px] px-3 pt-3 sm:px-5 sm:pt-4">
          <div
            ref={bar}
            data-tone={tone}
            data-scrolled={scrolled || open || undefined}
            className={`navbar mx-auto flex items-center justify-between gap-3 rounded-full py-2 pl-4 pr-2 ${ink} ${tone === "dark" ? "on-dark" : ""}`}
          >
            <Link href="/" className="group flex items-center gap-2.5" aria-label="BARYON home">
              <Mark size={26} core={tone === "dark" ? "#ffffff" : "#14181e"} className="transition-transform duration-700 [transition-timing-function:var(--ease-out)] group-hover:rotate-[120deg]" />
              <span className="wordmark text-[14.5px]">BARYON</span>
            </Link>

            <nav aria-label="Main" className="hidden sm:block">
              <div ref={links} className="relative flex items-center" onMouseLeave={() => glide(null)}>
                <span
                  className={`nav-pill absolute inset-y-0 rounded-full transition-[transform,width,opacity] duration-500 [transition-timing-function:var(--ease-out)] ${pill.on ? "opacity-100" : "opacity-0"}`}
                  style={{ width: pill.w, transform: `translateX(${pill.x}px)` }}
                  aria-hidden="true"
                />
                {LINKS.map(([href, label]) => {
                  const here = path === href || path.startsWith(`${href}/`);
                  return (
                    <Link
                      key={href}
                      href={href}
                      onMouseEnter={(e) => glide(e.currentTarget)}
                      onFocus={(e) => glide(e.currentTarget)}
                      onBlur={() => glide(null)}
                      aria-current={here ? "page" : undefined}
                      className={`relative px-2.5 py-2 text-[14.5px] md:px-4 font-medium transition-opacity ${here ? "opacity-100" : "opacity-70 hover:opacity-100"}`}
                    >
                      {label}
                      {here ? <span className="absolute bottom-0.5 left-1/2 h-1 w-1 -translate-x-1/2 rounded-full bg-current" aria-hidden="true" /> : null}
                    </Link>
                  );
                })}
              </div>
            </nav>

            <div className="flex items-center gap-2">
              {SOCIALS.length ? (
                <>
                  <SocialIcons tone={tone} className="hidden lg:flex" />
                  <span className={`mx-1 hidden h-5 w-px lg:block ${tone === "dark" ? "bg-white/15" : "bg-graphite/15"}`} aria-hidden="true" />
                </>
              ) : null}
              <Link href="/app" className={`btn ${tone === "dark" ? "btn-quark" : "btn-ink"} !h-10 !px-4 !text-[14px] ${open ? "invisible sm:visible" : ""}`}>
                <Lbl>Open the app</Lbl>
              </Link>
              <button
                ref={toggleRef}
                type="button"
                onClick={() => setOpen((o) => !o)}
                aria-expanded={open}
                aria-controls="mobile-menu"
                aria-label={open ? "Close menu" : "Open menu"}
                className={`grid h-10 w-10 place-items-center rounded-full sm:hidden ${tone === "dark" ? "bg-white/10" : "bg-graphite/[0.06]"}`}
              >
                <span className="relative block h-3 w-4" aria-hidden="true">
                  <span className={`absolute left-0 h-[1.5px] w-4 bg-current transition-all duration-300 ${open ? "top-[5px] rotate-45" : "top-0"}`} />
                  <span className={`absolute left-0 h-[1.5px] bg-current transition-all duration-300 ${open ? "bottom-[5.5px] w-4 -rotate-45" : "bottom-0 w-2.5"}`} />
                </span>
              </button>
            </div>
          </div>
        </div>
      </header>

      {/* phone menu: the whole screen becomes the chamber */}
      <div
        ref={menuRef}
        id="mobile-menu"
        className={`on-dark fixed inset-0 z-40 flex flex-col overflow-y-auto overflow-x-hidden overscroll-contain bg-void/[0.97] px-6 pb-10 pt-28 text-white backdrop-blur-xl transition-[opacity,visibility] duration-500 sm:hidden ${
          open ? "visible opacity-100" : "invisible opacity-0"
        }`}
        aria-hidden={!open}
      >
        <span className="bloom -left-24 top-24 h-72 w-72 bg-l-r opacity-25" aria-hidden="true" />
        <span className="bloom -right-24 bottom-24 h-72 w-72 bg-l-b opacity-25" aria-hidden="true" />
        <nav aria-label="Menu" className="relative flex shrink-0 flex-col">
          {[["/", "Home"], ["/app", "Your vault"], ...LINKS].map(([href, label], i) => (
            <Link
              key={href}
              href={href}
              tabIndex={open ? 0 : -1}
              onClick={() => setOpen(false)}
              className={`display border-b border-white/10 py-[clamp(9px,1.9vh,16px)] text-[clamp(30px,4.9vh,40px)] transition-[opacity,transform] duration-700 [transition-timing-function:var(--ease-out)] ${
                open ? "translate-y-0 opacity-100" : "translate-y-6 opacity-0"
              } ${path === href ? "text-white" : "text-white/60"}`}
              style={{ transitionDelay: open ? `${120 + i * 60}ms` : "0ms" }}
            >
              {label}
            </Link>
          ))}
        </nav>
        <div className="relative mt-auto flex shrink-0 flex-col gap-4 pt-6">
          {SOCIALS.length ? (
            <ul className={`grid gap-2 transition-[opacity,transform] duration-700 [transition-timing-function:var(--ease-out)] ${open ? "translate-y-0 opacity-100" : "translate-y-4 opacity-0"}`} style={{ transitionDelay: open ? "380ms" : "0ms" }}>
              {SOCIALS.map((s) => (
                <li key={s.kind}>
                  <a href={s.href} target="_blank" rel="noreferrer" tabIndex={open ? 0 : -1} className="flex items-center gap-3 rounded-2xl bg-white/[0.05] px-4 py-3 shadow-[inset_0_0_0_1px_rgb(255_255_255/0.08)]">
                    <span className="grid size-9 place-items-center rounded-xl bg-white/10">
                      <SocialGlyph kind={s.kind} size={17} />
                    </span>
                    <span className="flex-1">
                      <span className="block text-[15px] font-semibold">{s.name}</span>
                      <span className="data block text-[12px] text-mist">{s.handle}</span>
                    </span>
                    <span className="text-[13px] font-semibold text-white/70">{s.verb}</span>
                  </a>
                </li>
              ))}
            </ul>
          ) : null}
          <InstallApp className="self-center" />
          <Link href="/app" tabIndex={open ? 0 : -1} onClick={() => setOpen(false)} className="btn btn-quark w-full">
            <Lbl>Open the app</Lbl>
          </Link>
        </div>
      </div>
    </>
  );
}
