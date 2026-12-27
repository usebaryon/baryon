import { MARKETS } from "../markets";
import { describeTargets } from "../rebalance";
import type { ParsedOrder } from "./trader";

const SYMS = MARKETS.map((m) => m.symbol).join("|");
const NUM = String.raw`\$?\s*(\d+(?:[.,]\d+)?)\s*(?:usd|usdg|dollars?)?`;
const WEEKDAYS = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];
type Stance = "accumulate" | "hold" | "trim" | "watch";
type Fields = Omit<ParsedOrder, "restatement" | "understood" | "problem">;

function num(s: string) {
  return Number(s.replace(",", "."));
}

function everyHours(t: string): number | null {
  const m = t.match(/\bevery\s+(\d+)\s*(hour|hr|day|week|month)s?\b/);
  if (m) return Number(m[1]) * ({ hour: 1, hr: 1, day: 24, week: 168, month: 720 } as Record<string, number>)[m[2]];
  if (/\b(hourly|every hour|each hour)\b/.test(t)) return 1;
  if (/\b(daily|every day|each day|every morning|every weekday)\b/.test(t)) return 24;
  if (/\b(weekly|every week|each week|once a week)\b/.test(t) || WEEKDAYS.some((d) => t.includes(`every ${d}`))) return 168;
  if (/\b(monthly|every month|each month|once a month)\b/.test(t)) return 720;
  return null;
}

function cooldown(t: string) {
  if (/once an? hour/.test(t)) return 1;
  if (/once a week/.test(t)) return 168;
  return 24;
}

function restate(p: Fields) {
  if (p.kind === "rebalance") {
    const per = p.amount_usd >= 1 ? `, at most $${p.amount_usd} a trade` : "";
    return `Keep the vault at ${describeTargets(p.targets)}. The Saver trades back when an asset drifts ${p.band_pct} points${per}.`;
  }
  const amt = `$${p.amount_usd}`;
  if (p.kind === "dca") {
    const h = p.every_hours;
    const every = h === 1 ? "every hour" : h === 24 ? "every day" : h === 168 ? "every week" : h === 720 ? "every 30 days" : `every ${h} hours`;
    return `Buy ${amt} of ${p.symbol} ${every}.`;
  }
  const verb = p.side === "buy" ? `Buy ${amt} of ${p.symbol}` : p.sell_all ? `Sell every ${p.symbol} share the vault holds` : `Sell ${amt} of ${p.symbol}`;
  const when =
    p.trigger_kind === "price_below"
      ? `when the price is under $${p.trigger_value}`
      : p.trigger_kind === "price_above"
        ? `when the price is over $${p.trigger_value}`
        : p.trigger_kind === "drop_from_avg"
          ? `when it is ${p.trigger_value}% under its 24-hour average`
          : p.trigger_kind === "rise_from_avg"
            ? `when it is ${p.trigger_value}% over its 24-hour average`
            : p.trigger_kind === "below_cost"
              ? `when it is ${p.trigger_value}% under the average price the agents paid`
              : p.trigger_kind === "above_cost"
                ? `when it is ${p.trigger_value}% over the average price the agents paid`
                : `when the Researcher's stance is "${p.trigger_stance}"`;
  const c = p.cooldown_hours;
  const gap = c === 24 ? "at most once a day" : c === 168 ? "at most once a week" : c === 1 ? "at most once an hour" : `at most once every ${c} hours`;
  return `${verb} ${when}, ${gap}.`;
}

function done(p: Fields): ParsedOrder {
  return { understood: true, problem: "", ...p, restatement: restate(p) };
}

/**
 * Reads the common order shapes without a model call: repeating buys, price levels,
 * moves against the 24-hour average and Researcher stances. Returns null for anything else,
 * which then goes to the Trader model.
 */
export function quickParse(text: string): ParsedOrder | null {
  const t = text.toLowerCase().replace(/\s+/g, " ").trim();
  return mix(t) ?? protect(t) ?? plain(t);
}

const EMPTY = { sell_all: false, targets: [] as { symbol: string; pct: number }[], band_pct: 0 };

/** "keep 40% NVDA, 30% SPY, 30% USDG" (the rest is USDG when it adds up to less than 100), "within 5%", "up to $200 a trade". */
function mix(t: string): ParsedOrder | null {
  if (!/^(keep|hold|rebalance|target|maintain)\b/.test(t)) return null;
  const re = new RegExp(String.raw`(\d+(?:[.,]\d+)?)\s*%\s*(?:of\s+|in\s+)?\$?(${SYMS}|usdg|cash)\b`, "gi");
  const targets: { symbol: string; pct: number }[] = [];
  for (const m of t.matchAll(re)) {
    const sym = /usdg|cash/i.test(m[2]) ? "USDG" : m[2].toUpperCase();
    if (targets.some((x) => x.symbol === sym)) return null;
    targets.push({ symbol: sym, pct: num(m[1]) });
  }
  if (!targets.some((x) => x.symbol !== "USDG")) return null;
  const sum = targets.reduce((s, x) => s + x.pct, 0);
  if (sum < 100 && !targets.some((x) => x.symbol === "USDG")) targets.push({ symbol: "USDG", pct: Math.round((100 - sum) * 10) / 10 });
  const band = t.match(/(?:within|band(?: of)?|drifts?(?: by)?|off by)\s*(\d+(?:[.,]\d+)?)\s*(?:%|points?|pts?)/);
  const cap = t.match(/(?:up to|at most|max(?:imum)?)\s*\$\s*(\d+(?:[.,]\d+)?)\s*(?:a|per|each)\s*trade/);
  return done({
    ...EMPTY,
    kind: "rebalance",
    symbol: "MIX",
    side: "buy",
    amount_usd: cap ? num(cap[1]) : 0,
    trigger_kind: "none",
    trigger_value: 0,
    trigger_stance: "none",
    every_hours: 0,
    cooldown_hours: 1,
    targets,
    band_pct: band ? num(band[1]) : 5,
  });
}

/**
 * Stop-loss and take-profit against the average price the agents paid:
 * "stop-loss 8% on NVDA", "take profit 15% on NVDA", "sell all NVDA if it falls 8% below cost",
 * "sell $200 of NVDA when it is 20% above what I paid".
 */
function protect(t: string): ParsedOrder | null {
  let m: RegExpMatchArray | null;
  const sym = (s: string) => s.toUpperCase();
  const base = (symbol: string, kind: "below_cost" | "above_cost", value: number, amount: number | null) =>
    done({
      ...EMPTY,
      kind: "rule",
      symbol,
      side: "sell",
      amount_usd: amount ?? 0,
      sell_all: amount === null,
      trigger_kind: kind,
      trigger_value: value,
      trigger_stance: "none",
      every_hours: 0,
      cooldown_hours: cooldown(t),
    });
  if ((m = t.match(new RegExp(String.raw`^(stop[- ]?loss|take[- ]?profit)\s*(?:at|of)?\s*(\d+(?:[.,]\d+)?)\s*%\s*(?:on|for)\s*\$?(${SYMS})\b`, "i")))) {
    return base(sym(m[3]), /stop/.test(m[1]) ? "below_cost" : "above_cost", num(m[2]), null);
  }
  const head = t.match(new RegExp(String.raw`^sell\s+(?:(?:all|everything|every share)(?:\s+(?:of|my))?\s+\$?(${SYMS})|${NUM}\s+(?:of|in|worth of)?\s*\$?(${SYMS}))\b`, "i"));
  if (!head) return null;
  const rest = t.slice(head[0].length);
  const symbol = sym(head[1] ?? head[3]);
  const amount = head[1] ? null : num(head[2]);
  if ((m = rest.match(/(\d+(?:[.,]\d+)?)\s*%\s*(below|under|above|over)\s*(?:the\s+)?(?:(?:average\s+)?(?:cost|price paid|entry|buy price)|what (?:i|we|the agents) paid|the price (?:i|we|the agents) paid)/))) {
    return base(symbol, /below|under/.test(m[2]) ? "below_cost" : "above_cost", num(m[1]), amount);
  }
  if ((m = rest.match(/(falls?|drops?|loses?|rises?|gains?|climbs?)\s*(?:by)?\s*(\d+(?:[.,]\d+)?)\s*%\s*(?:below|under|above|over|from)\s*(?:the\s+)?(?:(?:average\s+)?(?:cost|price paid|entry|buy price)|what (?:i|we|the agents) paid)/))) {
    return base(symbol, /fall|drop|lose/.test(m[1]) ? "below_cost" : "above_cost", num(m[2]), amount);
  }
  if (amount === null && (m = rest.match(/(below|under|beneath|above|over)\s*\$\s*(\d+(?:[.,]\d+)?)/))) {
    return done({ ...EMPTY, kind: "rule", symbol, side: "sell", amount_usd: 0, sell_all: true, trigger_kind: /below|under|beneath/.test(m[1]) ? "price_below" : "price_above", trigger_value: num(m[2]), trigger_stance: "none", every_hours: 0, cooldown_hours: cooldown(rest) });
  }
  return null;
}

function plain(t: string): ParsedOrder | null {
  const head = t.match(new RegExp(String.raw`^(?:(buy|sell|add|dca)\s+)?${NUM}\s+(?:of|in|worth of|into)?\s*\$?(${SYMS})\b`, "i"));
  if (!head) return null;
  const side: "buy" | "sell" = head[1] === "sell" ? "sell" : "buy";
  const amount_usd = num(head[2]);
  const symbol = head[3].toUpperCase();
  const rest = t.slice(head[0].length);
  const base = {
    ...EMPTY,
    symbol,
    side,
    amount_usd,
    trigger_value: 0,
    trigger_stance: "none" as const,
    every_hours: 0,
    cooldown_hours: cooldown(rest),
  };

  let m: RegExpMatchArray | null;
  if ((m = rest.match(/(\d+(?:[.,]\d+)?)\s*%\s*(under|below|beneath|over|above)\s*(?:its|the)?\s*(?:day|daily|24[- ]?h(?:our)?)?\s*average/))) {
    return done({ ...base, kind: "rule", trigger_kind: /under|below|beneath/.test(m[2]) ? "drop_from_avg" : "rise_from_avg", trigger_value: num(m[1]) });
  }
  if ((m = rest.match(/(drops?|dips?|falls?|rises?|jumps?|climbs?|gains?)\s*(?:by)?\s*(\d+(?:[.,]\d+)?)\s*%/))) {
    return done({ ...base, kind: "rule", trigger_kind: /drop|dip|fall/.test(m[1]) ? "drop_from_avg" : "rise_from_avg", trigger_value: num(m[2]) });
  }
  if ((m = rest.match(/(below|under|beneath|above|over)\s*\$\s*(\d+(?:[.,]\d+)?)/))) {
    return done({ ...base, kind: "rule", trigger_kind: /below|under|beneath/.test(m[1]) ? "price_below" : "price_above", trigger_value: num(m[2]) });
  }
  if ((m = rest.match(/researcher\s+(?:says|stance is|is|rates it)\s*"?(accumulate|hold|trim|watch)/))) {
    return done({ ...base, kind: "rule", trigger_kind: "stance", trigger_stance: m[1] as Stance });
  }
  const every = everyHours(rest);
  if (every && side === "buy" && !/\b(when|if)\b/.test(rest)) {
    return done({ ...base, kind: "dca", trigger_kind: "none", every_hours: every, cooldown_hours: 24 });
  }
  return null;
}
