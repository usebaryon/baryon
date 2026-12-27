/**
 * Price alerts, the pure part: reading "/alert NVDA below 120" and deciding when one fires.
 * Kept free of the store and the chain so the tests can run it directly.
 */
export type AlertKind = "below" | "above" | "drop" | "rise";
export type AlertSpec = { symbol: string; kind: AlertKind; value: number };
export type AlertQuote = { symbol: string; price: number; vsDayAvg: number | null };

const WORDS: Record<string, AlertKind> = {
  below: "below",
  under: "below",
  above: "above",
  over: "above",
  drop: "drop",
  drops: "drop",
  down: "drop",
  falls: "drop",
  rise: "rise",
  rises: "rise",
  up: "rise",
};

export const ALERT_HELP = `Set one like:
/alert NVDA below 120: the price goes under $120
/alert SPY above 700: the price goes over $700
/alert TSLA drop 5: 5% under its 24-hour average
/alert AAPL rise 4: 4% over its 24-hour average`;

/** Reads the words after /alert. Returns the alert, or a line saying what is missing. */
export function parseAlert(args: string[], symbols: string[]): AlertSpec | string {
  const [rawSym, rawWord, rawNum] = args.map((a) => a.trim());
  if (!rawSym) return ALERT_HELP;
  const symbol = rawSym.toUpperCase().replace(/^\$/, "");
  if (!symbols.includes(symbol)) return `I know these tickers: ${symbols.join(", ")}.`;
  const kind = WORDS[(rawWord ?? "").toLowerCase()];
  if (!kind) return `Say below, above, drop or rise.\n${ALERT_HELP}`;
  const value = Number((rawNum ?? "").replace(/[$%,]/g, ""));
  if (!rawNum || !Number.isFinite(value) || value <= 0) return kind === "drop" || kind === "rise" ? "Add the percent, like /alert TSLA drop 5." : "Add the price in dollars, like /alert NVDA below 120.";
  if ((kind === "drop" || kind === "rise") && value > 50) return "Keep a percent alert at 50% or less.";
  return { symbol, kind, value };
}

/** Whether an alert's condition holds at this quote. A percent alert needs the 24-hour average. */
export function alertHit(a: AlertSpec, q: AlertQuote): boolean {
  if (q.price <= 0) return false;
  if (a.kind === "below") return q.price <= a.value;
  if (a.kind === "above") return q.price >= a.value;
  if (q.vsDayAvg === null) return false;
  if (a.kind === "drop") return q.vsDayAvg <= -a.value / 100;
  return q.vsDayAvg >= a.value / 100;
}

export function describeAlert(a: AlertSpec): string {
  if (a.kind === "below") return `${a.symbol} under $${a.value}`;
  if (a.kind === "above") return `${a.symbol} over $${a.value}`;
  return `${a.symbol} ${a.value}% ${a.kind === "drop" ? "under" : "over"} its 24-hour average`;
}

export const MAX_ALERTS = 10; // running alerts per Telegram chat or vault

/** Where a vault's own alerts are kept, beside the Telegram chats' (whose ids are numbers). */
export const vaultChannel = (vault: string) => `vault:${vault.toLowerCase()}`;
export const channelVault = (channel: string) => (channel.startsWith("vault:") ? channel.slice(6) : null);

/** Checks an alert the app sent. Returns it, or a line saying what is wrong. */
export function cleanAlert(x: unknown, symbols: string[]): AlertSpec | string {
  const a = (x ?? {}) as Partial<AlertSpec>;
  if (typeof a.symbol !== "string" || !symbols.includes(a.symbol)) return "Pick a stock from the list.";
  if (a.kind !== "below" && a.kind !== "above" && a.kind !== "drop" && a.kind !== "rise") return "Pick when to be told.";
  const pct = a.kind === "drop" || a.kind === "rise";
  if (typeof a.value !== "number" || !Number.isFinite(a.value) || a.value < 0.01) return pct ? "Give a percent, like 5." : "Give a price in dollars, like 120.";
  if (a.value > (pct ? 50 : 1_000_000)) return pct ? "Keep a percent alert at 50% or less." : "Give a price under $1,000,000.";
  return { symbol: a.symbol, kind: a.kind, value: Math.round(a.value * 100) / 100 };
}
