/**
 * The Researcher's track record: each stance scored against what the pool price did next.
 * Pure, so the same rules run on the page and in the tests.
 *
 *   accumulate  right when the price went up
 *   trim        right when the price went down
 *   hold        right when the price stayed within the band (2% over a day, 5% over a week)
 *   watch       not scored: it names no direction
 */
export type Horizon = "day" | "week";
export type Called = "accumulate" | "hold" | "trim" | "watch";
export type CallMark = { symbol: string; day: string; at: number; stance: Called; price: number | null; next: number | null; week: number | null };

export const HOLD_BAND: Record<Horizon, number> = { day: 0.02, week: 0.05 };
export const SCORED: Called[] = ["accumulate", "trim", "hold"];

export type Scored = CallMark & { move: number; right: boolean };
export type Tally = { calls: number; scored: number; right: number; rate: number | null; avgMove: number | null };

export function moveOf(m: CallMark, h: Horizon): number | null {
  const later = h === "day" ? m.next : m.week;
  if (m.price === null || later === null || m.price <= 0) return null;
  return later / m.price - 1;
}

export function isRight(stance: Called, move: number, h: Horizon): boolean | null {
  if (stance === "accumulate") return move > 0;
  if (stance === "trim") return move < 0;
  if (stance === "hold") return Math.abs(move) <= HOLD_BAND[h];
  return null;
}

/** Every call that can be judged at this horizon, newest first. */
export function scoreCalls(marks: CallMark[], h: Horizon): Scored[] {
  const out: Scored[] = [];
  for (const m of marks) {
    const move = moveOf(m, h);
    if (move === null) continue;
    const right = isRight(m.stance, move, h);
    if (right === null) continue;
    out.push({ ...m, move, right });
  }
  return out.sort((a, b) => b.at - a.at);
}

export function tally(marks: CallMark[], scored: Scored[]): Tally {
  const right = scored.filter((s) => s.right).length;
  return {
    calls: marks.length,
    scored: scored.length,
    right,
    rate: scored.length ? right / scored.length : null,
    avgMove: scored.length ? scored.reduce((a, s) => a + s.move, 0) / scored.length : null,
  };
}

export type TrackRecord = {
  horizon: Horizon;
  overall: Tally;
  byStance: { stance: Called; tally: Tally }[];
  bySymbol: { symbol: string; tally: Tally }[];
  /** How often the price simply rose over the same windows: what "accumulate" every time would have scored. */
  upShare: number | null;
  latest: Scored[];
};

export function trackRecord(marks: CallMark[], h: Horizon): TrackRecord {
  const scored = scoreCalls(marks, h);
  const windows = marks.map((m) => moveOf(m, h)).filter((x): x is number => x !== null);
  const symbols = [...new Set(marks.map((m) => m.symbol))];
  return {
    horizon: h,
    overall: tally(
      marks.filter((m) => m.stance !== "watch"),
      scored,
    ),
    byStance: SCORED.map((stance) =>
      ({
        stance,
        tally: tally(
          marks.filter((m) => m.stance === stance),
          scored.filter((s) => s.stance === stance),
        ),
      }),
    ),
    bySymbol: symbols
      .map((symbol) => ({
        symbol,
        tally: tally(
          marks.filter((m) => m.symbol === symbol && m.stance !== "watch"),
          scored.filter((s) => s.symbol === symbol),
        ),
      }))
      .filter((x) => x.tally.scored > 0)
      .sort((a, b) => b.tally.scored - a.tally.scored || a.symbol.localeCompare(b.symbol)),
    upShare: windows.length ? windows.filter((x) => x > 0).length / windows.length : null,
    latest: scored.slice(0, 24),
  };
}
