import "server-only";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { z } from "zod";
import { AgentRefused, claude, FALLBACK, MODEL } from "../claude";
import { MARKETS } from "../markets";
import { describeTargets } from "../rebalance";
import type { Order, Trigger } from "../store";

const ParsedOrder = z.object({
  understood: z.boolean().describe("False when the instruction is not a buy or sell rule BARYON can run."),
  problem: z.string().describe("When not understood: one sentence the owner can act on. Otherwise empty."),
  kind: z.enum(["rule", "dca", "rebalance"]).describe("dca = a repeating buy on a schedule; rule = a buy or sell when a condition is met; rebalance = keep the vault at a target mix."),
  symbol: z.string().describe("Ticker from the allowed list."),
  side: z.enum(["buy", "sell"]),
  amount_usd: z.number().describe("USDG to spend (buy) or USDG worth of stock to sell. For sell_all or rebalance: the most per trade, 0 for the vault's own limit."),
  sell_all: z.boolean().describe("True when a sell rule sells every share the vault holds of the stock."),
  trigger_kind: z.enum(["none", "price_below", "price_above", "drop_from_avg", "rise_from_avg", "stance", "below_cost", "above_cost"]),
  trigger_value: z.number().describe("Price in USD, or a percent for drop/rise and for below_cost/above_cost (stop-loss / take-profit against the average price the agents paid). 0 when not used."),
  trigger_stance: z.enum(["none", "accumulate", "hold", "trim", "watch"]),
  every_hours: z.number().describe("For dca: hours between buys (daily = 24, weekly = 168). 0 for rules."),
  cooldown_hours: z.number().describe("For rules: least hours between two fills. Default 24."),
  targets: z.array(z.object({ symbol: z.string(), pct: z.number() })).describe("For rebalance: percent per asset, USDG included, adding up to 100. Empty otherwise."),
  band_pct: z.number().describe("For rebalance: percentage points an asset may drift before trading. Default 5. 0 otherwise."),
  restatement: z.string().describe("The order in one plain sentence, as BARYON will run it."),
});

export type ParsedOrder = z.infer<typeof ParsedOrder>;

/** Turns the owner's own words into an order the cron can run. */
export async function parseOrder(text: string): Promise<ParsedOrder> {
  const res = await claude().beta.messages.parse({
    model: MODEL,
    max_tokens: 2000,
    output_config: { effort: "low", format: betaZodOutputFormat(ParsedOrder) },
    system: `You are the Trader in BARYON. Owners write standing orders for their stock vault in plain words. Convert one order into fields. Allowed tickers: ${MARKETS.map((m) => `${m.symbol} (${m.name})`).join(", ")}. Amounts are in US dollars (USDG). "Drop 5%" or "dips 5%" means drop_from_avg with value 5 (the 24-hour average price). A stance trigger fires when the Researcher's daily brief gives that stance. A plain repeating purchase ("$25 of SPY every week") is dca. "Stop-loss 8%" or "sell if it falls 8% below what I paid" is a sell rule with below_cost 8; "take profit at 15%" is above_cost 15; "sell all" sets sell_all. "Keep 40% NVDA, 30% SPY, 30% USDG" is rebalance; when the percents add up to less than 100, the rest is USDG. If the order names something outside the list, asks for leverage, shorting, or anything other than buying or selling these stocks with USDG, set understood to false and explain.`,
    messages: [{ role: "user", content: text }],
    ...FALLBACK,
  });
  if (res.stop_reason === "refusal" || !res.parsed_output) throw new AgentRefused("Trader could not read that order.");
  return res.parsed_output;
}

/** Validates the parsed fields and builds the stored order. Returns an error string when it cannot. */
export function toOrder(p: ParsedOrder, vault: string, text: string): Order | string {
  if (!p.understood) return p.problem || "BARYON can only buy or sell the listed stocks with USDG.";
  const now = new Date();
  if (p.kind === "rebalance") {
    const targets: { symbol: string; pct: number }[] = [];
    for (const t of p.targets) {
      const sym = t.symbol.toUpperCase();
      if (sym !== "USDG" && !MARKETS.some((m) => m.symbol === sym)) return `${t.symbol} is not on the list of stocks a vault can hold.`;
      if (!(t.pct > 0 && t.pct <= 100)) return "Give each asset a percent between 1 and 100.";
      if (targets.some((x) => x.symbol === sym)) return `${sym} is named twice.`;
      targets.push({ symbol: sym, pct: Math.round(t.pct * 10) / 10 });
    }
    const sum = targets.reduce((s, t) => s + t.pct, 0);
    if (sum < 100 && !targets.some((t) => t.symbol === "USDG")) targets.push({ symbol: "USDG", pct: Math.round((100 - sum) * 10) / 10 });
    if (Math.abs(targets.reduce((s, t) => s + t.pct, 0) - 100) > 0.5) return "The percents must add up to 100.";
    if (targets.filter((t) => t.symbol !== "USDG").length < 1) return "Name at least one stock in the mix.";
    const band = p.band_pct > 0 ? p.band_pct : 5;
    if (!(band >= 1 && band <= 25)) return "Give a drift band between 1 and 25 points.";
    return {
      id: crypto.randomUUID(),
      vault: vault.toLowerCase(),
      kind: "rebalance",
      text: text.trim().slice(0, 400),
      symbol: "MIX",
      side: "buy",
      amount_usd: p.amount_usd >= 1 ? Math.min(100_000, Math.round(p.amount_usd * 100) / 100) : 100_000,
      trigger: null,
      every_hours: null,
      cooldown_hours: 1,
      next_at: null,
      last_fired_at: null,
      targets,
      band_pct: band,
      active: true,
      created_at: now.toISOString(),
    };
  }
  const mk = MARKETS.find((m) => m.symbol === p.symbol.toUpperCase());
  if (!mk) return `${p.symbol} is not on the list of stocks a vault can hold.`;
  const sellAll = p.kind === "rule" && p.side === "sell" && p.sell_all;
  if (!sellAll && !(p.amount_usd >= 1 && p.amount_usd <= 100_000)) return "Give an amount between $1 and $100,000.";

  let trigger: Trigger | null = null;
  if (p.kind === "rule") {
    switch (p.trigger_kind) {
      case "price_below":
      case "price_above":
        if (!(p.trigger_value > 0)) return "Give the price the rule should watch for.";
        trigger = { kind: p.trigger_kind, value: p.trigger_value };
        break;
      case "drop_from_avg":
      case "rise_from_avg":
        if (!(p.trigger_value > 0 && p.trigger_value < 90)) return "Give a percent between 0 and 90.";
        trigger = { kind: p.trigger_kind, value: p.trigger_value };
        break;
      case "stance":
        if (p.trigger_stance === "none") return "Say which Researcher stance should trigger the rule.";
        trigger = { kind: "stance", value: p.trigger_stance };
        break;
      case "below_cost":
      case "above_cost":
        if (p.side !== "sell") return "Stop-loss and take-profit rules sell. Write it as a sale.";
        if (!(p.trigger_value > 0 && p.trigger_value < (p.trigger_kind === "below_cost" ? 90 : 1000))) return "Give a percent from the price the agents paid, like 8%.";
        trigger = { kind: p.trigger_kind, value: p.trigger_value };
        break;
      default:
        return "A rule needs a condition, like a price, a percent move or a Researcher stance.";
    }
  } else if (p.side !== "buy" || !(p.every_hours >= 1)) {
    return "A repeating order buys on a schedule: say how much and how often.";
  }

  return {
    id: crypto.randomUUID(),
    vault: vault.toLowerCase(),
    kind: p.kind,
    text: text.trim().slice(0, 400),
    symbol: mk.symbol,
    side: p.side,
    amount_usd: sellAll ? (p.amount_usd >= 1 ? Math.min(100_000, Math.round(p.amount_usd * 100) / 100) : 100_000) : Math.round(p.amount_usd * 100) / 100,
    sell_all: sellAll || undefined,
    trigger,
    every_hours: p.kind === "dca" ? Math.round(p.every_hours) : null,
    cooldown_hours: Math.max(1, Math.round(p.cooldown_hours || 24)),
    next_at: p.kind === "dca" ? now.toISOString() : null,
    last_fired_at: null,
    active: true,
    created_at: now.toISOString(),
  };
}

export function describeTrigger(t: Trigger | null) {
  if (!t) return "";
  switch (t.kind) {
    case "price_below":
      return `price under $${t.value}`;
    case "price_above":
      return `price over $${t.value}`;
    case "drop_from_avg":
      return `${t.value}% under its 24h average`;
    case "rise_from_avg":
      return `${t.value}% over its 24h average`;
    case "stance":
      return `Researcher says "${t.value}"`;
    case "below_cost":
      return `${t.value}% under the price the agents paid`;
    case "above_cost":
      return `${t.value}% over the price the agents paid`;
  }
}

/** One line for an order of any kind, as the desk log and the app show it. */
export function describeOrder(o: Pick<Order, "kind" | "targets" | "band_pct" | "trigger">) {
  if (o.kind === "rebalance") return `keep ${describeTargets(o.targets ?? [])}, within ${o.band_pct ?? 5} points`;
  return describeTrigger(o.trigger);
}
