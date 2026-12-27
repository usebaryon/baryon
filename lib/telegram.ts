import "server-only";
import { formatUnits, getAddress } from "viem";
import { USDG_DECIMALS } from "./chain";
import { bySymbol, MARKETS } from "./markets";
import { getQuotes, type Quote } from "./prices";
import { listCouncil, tgChats, tgSubs, type Brief, type CouncilEntry } from "./store";

const TOKEN = process.env.TELEGRAM_BOT_TOKEN;
const API = process.env.TELEGRAM_API_BASE || "https://api.telegram.org"; // a local Bot API server can stand in
export const SITE = process.env.NEXT_PUBLIC_SITE_URL || "https://usebaryon.com";
export const hasTelegram = () => Boolean(TOKEN);

export const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/** Sends one message. Failures are swallowed: a missed note must never stop a trade. */
export async function tgSend(chatId: string | number, html: string, buttons?: { text: string; url: string }[]) {
  if (!TOKEN) return false;
  try {
    const r = await fetch(`${API}/bot${TOKEN}/sendMessage`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        chat_id: chatId,
        text: html.slice(0, 4000),
        parse_mode: "HTML",
        link_preview_options: { is_disabled: true },
        ...(buttons?.length ? { reply_markup: { inline_keyboard: [buttons.map((b) => ({ text: b.text, url: b.url }))] } } : {}),
      }),
      signal: AbortSignal.timeout(8_000),
    });
    return r.ok;
  } catch {
    return false;
  }
}

export async function tgTyping(chatId: string | number) {
  if (!TOKEN) return;
  await fetch(`${API}/bot${TOKEN}/sendChatAction`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ chat_id: chatId, action: "typing" }),
    signal: AbortSignal.timeout(5_000),
  }).catch(() => {});
}

const short = (a: string) => `${a.slice(0, 6)}…${a.slice(-4)}`;
const pct = (x: number | null) => (x === null ? "" : Math.abs(x) < 0.0005 ? "0.0%" : `${x > 0 ? "+" : ""}${(x * 100).toFixed(1)}%`);
const AGENT = { researcher: "Researcher", trader: "Trader", saver: "Saver" } as const;

export function pricesText(quotes: Quote[]) {
  const rows = quotes.map((q) => `${q.symbol.padEnd(5)} ${q.price.toFixed(2).padStart(9)}  ${pct(q.vsDayAvg).padStart(6)}`);
  return `<b>Prices in the vault pools</b> (USDG, vs 24h average)\n<pre>${esc(rows.join("\n"))}</pre>`;
}

export async function priceText(symbol: string) {
  const m = bySymbol(symbol.toUpperCase());
  if (!m) return `I know these tickers: ${MARKETS.map((x) => x.symbol).join(", ")}.`;
  const q = (await getQuotes()).find((x) => x.symbol === m.symbol);
  if (!q) return `No price for ${m.symbol} right now. Try again in a minute.`;
  return `<b>${m.symbol}</b> · ${esc(m.name)}\n<code>${q.price.toFixed(2)} USDG</code>\n30-minute average ${q.avg30m.toFixed(2)} · ${pct(q.vsDayAvg) || "flat"} vs its 24h average`;
}

export function briefText(b: Brief) {
  const stances = b.notes.map((n) => `${n.symbol} <i>${n.stance}</i>`).join(" · ");
  return `<b>${esc(b.headline)}</b>\n${esc(b.summary)}\n\n${stances}\n\n<a href="${SITE}/brief/${b.id}">Full brief and sources</a>`;
}

export function entryText(e: CouncilEntry) {
  const tx = e.tx ? `\n<a href="https://robinhoodchain.blockscout.com/tx/${e.tx}">Transaction</a>` : "";
  return `<b>${AGENT[e.agent]}</b> · ${e.kind}\n${esc(e.text)}${tx}`;
}

export async function logText(vaults: string[]) {
  const lists = await Promise.all(vaults.map((v) => listCouncil(v, 6)));
  const all = lists.flat().filter((e, i, a) => a.findIndex((x) => x.id === e.id) === i);
  all.sort((a, b) => b.at.localeCompare(a.at));
  if (!all.length) return "The log is empty so far.";
  return all
    .slice(0, 6)
    .map((e) => `<code>${e.at.slice(5, 16).replace("T", " ")}</code> ${entryText(e)}`)
    .join("\n\n");
}

export function vaultLine(address: string, usd: bigint, agentsOn: boolean) {
  return `<code>${short(getAddress(address))}</code> · ${Number(formatUnits(usd, USDG_DECIMALS)).toFixed(2)} USDG idle · agents ${agentsOn ? "on" : "off"}`;
}

/** Tells every chat linked to the vault about a desk entry. */
export async function notifyVault(vault: string, e: CouncilEntry) {
  if (!TOKEN) return;
  const chats = await tgChats(vault).catch(() => []);
  await Promise.all(chats.map((c) => tgSend(c, `<code>${short(getAddress(vault))}</code>\n${entryText(e)}`)));
}

/** Sends the new brief to every chat that asked for it with /daily. */
export async function broadcastBrief(b: Brief) {
  if (!TOKEN) return;
  const chats = await tgSubs().catch(() => []);
  for (const c of chats) await tgSend(c, briefText(b));
}
