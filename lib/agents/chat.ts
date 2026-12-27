import "server-only";
import type Anthropic from "@anthropic-ai/sdk";
import { formatUnits, type Address } from "viem";
import { claude, FALLBACK, MODEL } from "../claude";
import { USDG_DECIMALS } from "../chain";
import { getQuotes } from "../prices";
import { latestBrief, listCouncil, listOrders } from "../store";
import { readVault } from "./desk";
import { describeOrder, describeTrigger } from "./trader";

const SYSTEM = `You are BARYON, a desk of three agents that look after one person's vault of tokenized US stocks on Robinhood Chain. Speak as the desk, and say which agent you speak for when it matters:
- Researcher: reads the news every morning and gives each stock a stance (accumulate, hold, trim, watch).
- Trader: runs the owner's written rules, such as "buy $50 of NVDA if it drops 4% under its day average".
- Saver: runs repeating buys, such as "$25 of SPY every Monday".

What the vault lets the agents do, enforced by its contract: swap between USDG and the stocks the owner allowed, inside the vault, up to the owner's per-trade size and daily budget, and only near the pool's 30-minute average price. The agents can never withdraw; only the owner can, at any time. The owner turns the agents off by clearing the executor.

Answer in plain, short sentences. Use the numbers in the context below and say when you do not have one. You do not give personal financial advice or promise returns. To add an order, the owner types it in the Orders box and signs it; you can suggest wording for it.`;

export async function chatContext(vault: Address | null) {
  const [quotes, brief] = await Promise.all([getQuotes(), latestBrief()]);
  const lines = [
    `Prices on Robinhood Chain (USDG): ${quotes.map((q) => `${q.symbol} ${q.price.toFixed(2)}${q.vsDayAvg === null ? "" : ` (${(q.vsDayAvg * 100).toFixed(1)}% vs 24h avg)`}`).join("; ")}`,
    brief
      ? `Latest brief (${brief.id}): ${brief.headline}. ${brief.summary} Stances: ${brief.notes.map((n) => `${n.symbol} ${n.stance}`).join(", ")}.`
      : "No brief has been written yet.",
  ];
  if (vault) {
    const [v, orders, council] = await Promise.all([readVault(vault).catch(() => null), listOrders(vault), listCouncil(vault, 8)]);
    if (v) {
      const f = (n: bigint) => Number(formatUnits(n, USDG_DECIMALS)).toFixed(2);
      lines.push(
        `Vault ${vault}: ${f(v.usd)} USDG idle; per-trade cap $${f(v.maxTrade)}, daily budget $${f(v.dailyCap)} ($${f(v.remainingToday)} left today); price band ${v.maxSlippageBps / 100}%; agents ${/^0x0+$/.test(v.executor) ? "off" : "on"}.`,
      );
    }
    lines.push(
      orders.length
        ? `Orders: ${orders.map((o) => `[${o.active ? "on" : "paused"}] ${o.kind === "dca" ? `Saver buys $${o.amount_usd} ${o.symbol} every ${o.every_hours}h` : o.kind === "rebalance" ? `Saver keeps ${describeOrder(o)}` : `Trader ${o.side}s ${o.sell_all ? "every share of" : `$${o.amount_usd}`} ${o.symbol} when ${describeTrigger(o.trigger)}`}`).join("; ")}`
        : "No orders yet.",
    );
    if (council.length) lines.push(`Recent desk log: ${council.map((c) => `${c.at.slice(0, 16)} ${c.agent}: ${c.text}`).join(" | ")}`);
  }
  return lines.join("\n");
}

export async function streamChat(vault: Address | null, history: Anthropic.Beta.BetaMessageParam[]) {
  const context = await chatContext(vault);
  return claude().beta.messages.stream({
    model: MODEL,
    max_tokens: 4000,
    output_config: { effort: "low" },
    system: [
      { type: "text", text: SYSTEM, cache_control: { type: "ephemeral" } },
      { type: "text", text: `Context, ${new Date().toISOString().slice(0, 16)} UTC:\n${context}` },
    ],
    messages: history,
    ...FALLBACK,
  });
}

/** One question from Telegram, answered in full (no streaming there). */
export async function askDesk(vault: Address | null, question: string) {
  const stream = await streamChat(vault, [{ role: "user", content: question.slice(0, 2000) }]);
  const msg = await stream.finalMessage();
  if (msg.stop_reason === "refusal") return "The desk can't help with that one.";
  return msg.content.flatMap((b) => (b.type === "text" ? [b.text] : [])).join("").trim() || "The desk had nothing to add.";
}
