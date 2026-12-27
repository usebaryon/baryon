"use client";

import { useState } from "react";

export function CopyText({ text, label = "Copy", className = "btn btn-line !h-9 !px-3.5 text-[13.5px]" }: { text: string; label?: string; className?: string }) {
  const [done, setDone] = useState(false);
  return (
    <button
      type="button"
      className={className}
      onClick={async () => {
        await navigator.clipboard.writeText(text).catch(() => {});
        setDone(true);
        setTimeout(() => setDone(false), 1600);
      }}
      aria-live="polite"
    >
      {done ? "Copied" : label}
    </button>
  );
}
