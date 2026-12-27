"use client";

import { useEffect, useState } from "react";
import type { RuleStance, TodayNote } from "@/lib/rules";

export type BriefNote = { symbol: string; stance: RuleStance; reason: string };

/**
 * Today's Researcher notes by stock (UTC date), or an empty map when there is no brief today.
 * `null` while loading.
 */
export function useTodayNotes() {
  const [notes, setNotes] = useState<Map<string, BriefNote> | null>(null);
  useEffect(() => {
    let live = true;
    fetch("/api/brief")
      .then((r) => r.json())
      .then((d) => {
        if (!live) return;
        const b = (d.briefs ?? [])[0] as { id: string; notes: BriefNote[] } | undefined;
        const today = new Date().toISOString().slice(0, 10);
        setNotes(new Map(b && b.id === today ? b.notes.map((n) => [n.symbol, n]) : []));
      })
      .catch(() => live && setNotes(new Map()));
    return () => {
      live = false;
    };
  }, []);
  return notes;
}

export const noteFor = (notes: Map<string, BriefNote> | null, symbol: string): TodayNote => {
  const n = notes?.get(symbol);
  return n ? { stance: n.stance, reason: n.reason } : null;
};

export const STANCE_TONE: Record<RuleStance, string> = {
  accumulate: "bg-q-g/10 text-ink-g",
  trim: "bg-q-r/10 text-ink-r",
  hold: "bg-table text-graphite/80",
  watch: "bg-q-b/10 text-q-b",
};
