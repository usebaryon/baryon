import "server-only";
import { ogImage } from "./og";
import type { Brief } from "./store";

/** The share card of a brief: its headline and how many stances of each kind it gave. */
export function briefOgImage(b: Brief | null) {
  if (!b) return ogImage("Daily brief.", "Before the US open, every weekday.");
  const parts = (["accumulate", "hold", "trim", "watch"] as const).map((s) => [s, b.notes.filter((n) => n.stance === s).length] as const).filter(([, n]) => n);
  const head = b.headline.length > 72 ? `${b.headline.slice(0, 70).replace(/\s+\S*$/, "")}…` : b.headline;
  return ogImage(head, `Brief for ${b.id} · ${parts.map(([s, n]) => `${n} ${s}`).join(" · ") || "no stances"}`);
}
