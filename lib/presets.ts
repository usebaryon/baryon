/**
 * Ready-made strategies: a few plain-language orders that work together, added with one signature.
 * Every line is written so the desk's own parser reads it without a model, and each preset uses only
 * stocks the vault has opened to the agents, sized inside the vault's per-trade limit.
 */
export type Preset = { id: "steady" | "balanced" | "growth"; name: string; blurb: string; q: "q-b" | "q-g" | "q-r"; texts: string[] };

const pick = (allowed: string[], prefer: string[], not: string[] = [], fallback = true) =>
  prefer.find((s) => allowed.includes(s) && !not.includes(s)) ?? (fallback ? allowed.find((s) => !not.includes(s)) : undefined) ?? null;

export function presets(allowed: string[], maxTrade?: number): Preset[] {
  const cap = (n: number) => Math.max(1, Math.floor(maxTrade && maxTrade >= 1 ? Math.min(n, maxTrade) : n));
  const index = pick(allowed, ["SPY", "QQQ"], [], false); // "the broad market" means an index fund, nothing else
  // the mix pairs two index funds; a single stock is not swapped in for the second one
  const tech = pick(allowed, ["QQQ", "SPY"], index ? [index] : [], false);
  const mover = pick(allowed, ["NVDA", "TSLA", "META", "AMZN", "MSFT"], [index, tech].filter(Boolean) as string[]);
  const out: Preset[] = [];
  if (index)
    out.push({
      id: "steady",
      name: "Steady",
      blurb: "A small weekly buy of the broad market, with a floor under it.",
      q: "q-b",
      texts: [`Buy $${cap(25)} of ${index} every week`, `Stop-loss 10% on ${index}`],
    });
  if (index && tech)
    out.push({
      id: "balanced",
      name: "Balanced",
      blurb: "A fixed mix the Saver keeps in place, a third of it in USDG.",
      q: "q-g",
      texts: [`Keep 40% ${index}, 30% ${tech}, 30% USDG`],
    });
  if (index && mover)
    out.push({
      id: "growth",
      name: "Growth",
      blurb: "Weekly market buys, plus dips in one stock bought and profits taken.",
      q: "q-r",
      texts: [`Buy $${cap(25)} of ${index} every week`, `Buy $${cap(50)} of ${mover} when it drops 4%`, `Take profit 20% on ${mover}`],
    });
  return out;
}

/** What the owner signs to add a preset: its name and every order, line by line. */
export const presetDetail = (name: string, texts: string[]) => `Preset ${name}:\n${texts.join("\n")}`;
