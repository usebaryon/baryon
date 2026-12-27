"use client";

import { useEffect, useRef, useState } from "react";

/** "On this page": the section you are reading is marked, and a bar slides to it. */
export function Toc({ items }: { items: [string, string][] }) {
  const [active, setActive] = useState(items[0]?.[0]);
  const list = useRef<HTMLDivElement>(null);
  const [bar, setBar] = useState({ y: 0, h: 0 });

  useEffect(() => {
    const els = items.map(([id]) => document.getElementById(id)).filter((e): e is HTMLElement => !!e);
    const io = new IntersectionObserver(
      (entries) => {
        const seen = entries.filter((e) => e.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top);
        if (seen[0]) setActive(seen[0].target.id);
      },
      { rootMargin: "-20% 0px -70% 0px" },
    );
    els.forEach((e) => io.observe(e));
    return () => io.disconnect();
  }, [items]);

  useEffect(() => {
    const a = list.current?.querySelector<HTMLElement>(`[data-id="${active}"]`);
    if (a) setBar({ y: a.offsetTop, h: a.offsetHeight });
  }, [active]);

  return (
    <nav aria-label="On this page" className="sticky top-28">
      <span className="eyebrow mb-4 block">On this page</span>
      <div ref={list} className="relative flex flex-col border-l border-rule">
        <span
          className="absolute -left-px w-[2px] rounded-full bg-[linear-gradient(var(--color-l-r),var(--color-l-g),var(--color-l-b))] transition-all duration-500 [transition-timing-function:var(--ease-out)]"
          style={{ top: bar.y, height: bar.h }}
          aria-hidden="true"
        />
        {items.map(([id, t]) => (
          <a
            key={id}
            data-id={id}
            href={`#${id}`}
            aria-current={active === id ? "location" : undefined}
            className={`py-2 pl-4 text-[14.5px] transition-colors ${active === id ? "font-semibold text-graphite" : "text-pencil hover:text-graphite"}`}
          >
            {t}
          </a>
        ))}
      </div>
    </nav>
  );
}
