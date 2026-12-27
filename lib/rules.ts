/**
 * Whether a rule's condition holds right now. One function for the desk, which acts on it,
 * and for the app, which shows the owner how far each rule is from firing.
 */

export type RuleStance = "accumulate" | "hold" | "trim" | "watch";

export type RuleTrigger =
  | { kind: "price_below"; value: number }
  | { kind: "price_above"; value: number }
  | { kind: "drop_from_avg"; value: number }
  | { kind: "rise_from_avg"; value: number }
  | { kind: "stance"; value: RuleStance }
  | { kind: "below_cost"; value: number } // stop-loss: percent under the average price the agents paid
  | { kind: "above_cost"; value: number }; // take-profit: percent over it

/** `cost` is the average price the agents paid for the shares still held, when there were agent buys. */
export type RuleQuote = { price: number; vsDayAvg: number | null; cost?: number | null };

/** Today's Researcher note on the stock, if today's brief has one. */
export type TodayNote = { stance: RuleStance; reason: string } | null;

export type RuleCheck =
  | { met: true; reason: string }
  | { met: false; waiting: string; progress: number | null }; // progress 0..1 toward the condition, when it has a distance

const $ = (n: number) => `$${n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const pct = (n: number) => `${n.toFixed(1)}%`;

export function checkRule(t: RuleTrigger, symbol: string, q: RuleQuote, note: TodayNote, noteKnown = true): RuleCheck {
  const p = q.price;
  const vs = q.vsDayAvg === null ? null : q.vsDayAvg * 100;
  switch (t.kind) {
    case "price_below":
      if (p > 0 && p < t.value) return { met: true, reason: `${symbol} at $${p.toFixed(2)}, under $${t.value}` };
      return { met: false, waiting: `${symbol} is ${$(p)}. It fires under ${$(t.value)}, ${pct(((p - t.value) / p) * 100)} lower.`, progress: p > 0 ? Math.max(0, Math.min(1, t.value / p)) : null };
    case "price_above":
      if (p > t.value) return { met: true, reason: `${symbol} at $${p.toFixed(2)}, over $${t.value}` };
      return { met: false, waiting: `${symbol} is ${$(p)}. It fires over ${$(t.value)}, ${pct(((t.value - p) / t.value) * 100)} higher.`, progress: t.value > 0 ? Math.max(0, Math.min(1, p / t.value)) : null };
    case "drop_from_avg":
      if (vs !== null && vs <= -t.value) return { met: true, reason: `${symbol} at $${p.toFixed(2)}, ${Math.abs(vs).toFixed(1)}% under its 24h average` };
      if (vs === null) return { met: false, waiting: `Waiting for a 24-hour average for ${symbol}.`, progress: null };
      return {
        met: false,
        waiting: `${symbol} is ${vs < 0 ? `${pct(-vs)} under` : `${pct(vs)} over`} its 24h average. It fires at ${pct(t.value)} under.`,
        progress: Math.max(0, Math.min(1, -vs / t.value)),
      };
    case "rise_from_avg":
      if (vs !== null && vs >= t.value) return { met: true, reason: `${symbol} at $${p.toFixed(2)}, ${vs.toFixed(1)}% over its 24h average` };
      if (vs === null) return { met: false, waiting: `Waiting for a 24-hour average for ${symbol}.`, progress: null };
      return {
        met: false,
        waiting: `${symbol} is ${vs < 0 ? `${pct(-vs)} under` : `${pct(vs)} over`} its 24h average. It fires at ${pct(t.value)} over.`,
        progress: Math.max(0, Math.min(1, vs / t.value)),
      };
    case "below_cost":
    case "above_cost": {
      const c = q.cost ?? null;
      if (!c) return { met: false, waiting: `No shares of ${symbol} bought by the agents yet, so there is no price to measure from.`, progress: null };
      const down = t.kind === "below_cost";
      const line = c * (down ? 1 - t.value / 100 : 1 + t.value / 100);
      const vsCost = ((p - c) / c) * 100;
      if (p > 0 && (down ? p <= line : p >= line)) {
        return { met: true, reason: `${symbol} at $${p.toFixed(2)}, ${Math.abs(vsCost).toFixed(1)}% ${down ? "under" : "over"} the $${c.toFixed(2)} the agents paid on average` };
      }
      const where = `${symbol} is ${$(p)}, ${Math.abs(vsCost).toFixed(1)}% ${vsCost < 0 ? "under" : "over"} the ${$(c)} the agents paid.`;
      return {
        met: false,
        waiting: `${where} It fires at ${$(line)}, ${pct(t.value)} ${down ? "under" : "over"}.`,
        // how far the price has travelled from the paid price toward the line
        progress: p > 0 ? Math.max(0, Math.min(1, down ? (c - p) / (c - line) : (p - c) / (line - c))) : null,
      };
    }
    case "stance":
      if (note?.stance === t.value) return { met: true, reason: `today's brief says "${t.value}" on ${symbol}: ${note.reason}` };
      if (!noteKnown) return { met: false, waiting: `Reading today's brief…`, progress: null };
      return {
        met: false,
        waiting: note ? `Today's brief says "${note.stance}" on ${symbol}. It fires on "${t.value}".` : `No brief on ${symbol} today yet. It fires when the Researcher says "${t.value}".`,
        progress: null,
      };
  }
}

/** "2d 4h", "5h 12m", "8 min": the time until `ms` from `now`. */
export function until(ms: number, now: number) {
  const s = Math.max(0, Math.round((ms - now) / 1000));
  const d = Math.floor(s / 86400);
  const h = Math.floor((s % 86400) / 3600);
  const m = Math.floor((s % 3600) / 60);
  if (d) return `${d}d ${h}h`;
  if (h) return `${h}h ${m}m`;
  return m <= 1 ? "a minute" : `${m} min`;
}

/** The next 00:00 UTC, when the vault's daily budget starts over. */
export function nextUtcMidnight(now: number) {
  return Math.floor(now / 86_400_000) * 86_400_000 + 86_400_000;
}
