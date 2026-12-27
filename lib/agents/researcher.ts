import "server-only";
import { broadcastBrief } from "../telegram";
import type Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { z } from "zod";
import { AgentRefused, claude, FALLBACK, MODEL, textOf } from "../claude";
import { MARKETS } from "../markets";
import { getQuotes, type Quote } from "../prices";
import { pickSources } from "../sources";
import { addCouncil, saveBrief, type Brief } from "../store";

const SYSTEM = `You are the Researcher in BARYON, a three-agent desk that manages personal vaults of tokenized US stocks on Robinhood Chain. The Trader and the Saver act on what you write, inside limits each vault owner sets on-chain.

Write for a retail owner who checks in once a day. Be concrete: name the event, the number, the date. Separate what happened from what you think it means. When the news is thin, say so instead of filling space. You never give personal financial advice; you describe what the market is doing and how each name looks against its own recent price.`;

const SEARCHES = 10; // for 14 stocks, so related names share a search

const BriefSchema = z.object({
  headline: z.string().describe("One line, under 90 characters, about the day for these stocks."),
  summary: z.string().describe("Three to five sentences on what moved and why."),
  notes: z
    .array(
      z.object({
        symbol: z.string(),
        stance: z.enum(["accumulate", "hold", "trim", "watch"]),
        reason: z.string().describe("One or two sentences, specific to this stock."),
      }),
    )
    .describe("One note per stock in the list, in the same order."),
});

function table(quotes: Quote[]) {
  return quotes
    .map(
      (q) =>
        `${q.symbol} (${q.name}): on-chain ${q.price.toFixed(2)} USDG, ` +
        (q.vsDayAvg === null ? "no 24h history" : `${(q.vsDayAvg * 100).toFixed(2)}% vs its 24h average`),
    )
    .join("\n");
}

/** What one brief used, kept in the run log so its cost can be followed. */
export type BriefUsage = { tokens_in: number; tokens_cached: number; tokens_out: number; searches: number };

/** Searches the news, then writes and stores today's brief. Returns it with what it used. */
export async function runResearcher(): Promise<{ brief: Brief; usage: BriefUsage }> {
  const usage: BriefUsage = { tokens_in: 0, tokens_cached: 0, tokens_out: 0, searches: 0 };
  const count = (u: Anthropic.Beta.BetaUsage) => {
    usage.tokens_in += u.input_tokens + (u.cache_creation_input_tokens ?? 0);
    usage.tokens_cached += u.cache_read_input_tokens ?? 0;
    usage.tokens_out += u.output_tokens;
    usage.searches += u.server_tool_use?.web_search_requests ?? 0;
  };
  const quotes = await getQuotes();
  const today = new Date().toISOString().slice(0, 10);
  const c = claude();

  // 1. Read the news with web search.
  const messages: Anthropic.Beta.BetaMessageParam[] = [
    {
      role: "user",
      content: `Today is ${today} (UTC). These are the stocks BARYON vaults can hold, with prices from Robinhood Chain pools:\n\n${table(quotes)}\n\nSearch for the news from the last 24 hours that matters for these names: earnings, guidance, product news, analyst moves, macro data and index moves. You have ${SEARCHES} searches for ${MARKETS.length} names: spend the first on the market as a whole, then put two or three related names in each search so that every name is looked at. Then write research notes: a paragraph on the market as a whole and a short one per stock, saying plainly when nothing new turned up for it. After each fact, put the full address of the page it came from in brackets.`,
    },
  ];
  const tools: Anthropic.Beta.BetaToolUnion[] = [{ type: "web_search_20260318", name: "web_search", max_uses: SEARCHES }];
  let container: string | undefined;
  let res = await c.beta.messages.create({
    model: MODEL,
    max_tokens: 16000,
    system: SYSTEM,
    output_config: { effort: "medium" },
    tools,
    messages,
    ...FALLBACK,
  });
  count(res.usage);
  for (let i = 0; i < 5 && res.stop_reason === "pause_turn"; i++) {
    container = res.container?.id ?? container;
    messages.push({ role: "assistant", content: res.content });
    res = await c.beta.messages.create({
      model: MODEL,
      max_tokens: 16000,
      system: SYSTEM,
      output_config: { effort: "medium" },
      tools,
      messages,
      ...(container ? { container } : {}),
      ...FALLBACK,
    });
    count(res.usage);
  }
  if (res.stop_reason === "refusal") throw new AgentRefused("Researcher declined the news search.");

  const all = [...messages.filter((m) => m.role === "assistant").flatMap((m) => m.content as Anthropic.Beta.BetaContentBlock[]), ...res.content];
  const notes = all.filter((b) => b.type === "text").length ? textOf(all) : "";

  // 2. Turn the notes into a brief with one stance per stock.
  const parsed = await c.beta.messages.parse({
    model: MODEL,
    max_tokens: 8000,
    system: SYSTEM,
    output_config: { effort: "medium", format: betaZodOutputFormat(BriefSchema) },
    messages: [
      {
        role: "user",
        content: `Prices:\n${table(quotes)}\n\nResearch notes:\n${notes || "(no notable news found)"}\n\nWrite today's brief. Give every stock in the price list exactly one note, in the list's order: ${MARKETS.map((m) => m.symbol).join(", ")}. For a stock without news in the notes, say that no company news turned up and describe its price. Write for a reader who never sees the notes: no web addresses, and nothing about searches or tools.`,
      },
    ],
    ...FALLBACK,
  });
  count(parsed.usage);
  if (parsed.stop_reason === "refusal" || !parsed.parsed_output) {
    throw new AgentRefused("Researcher could not write today's brief.");
  }

  const known = new Set(MARKETS.map((m) => m.symbol));
  const brief: Brief = {
    id: today,
    created_at: new Date().toISOString(),
    headline: parsed.parsed_output.headline,
    summary: parsed.parsed_output.summary,
    notes: parsed.parsed_output.notes.filter((n) => known.has(n.symbol.toUpperCase())).map((n) => ({ ...n, symbol: n.symbol.toUpperCase() })),
    sources: pickSources(all, notes),
  };
  await saveBrief(brief);
  await broadcastBrief(brief);
  await addCouncil({ vault: null, agent: "researcher", kind: "note", text: `Brief for ${today}: ${brief.headline}`, tx: null });
  return { brief, usage };
}
