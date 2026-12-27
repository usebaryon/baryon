import type Anthropic from "@anthropic-ai/sdk";
import { webLink } from "./safe";

type Page = { url: string; title: string };

/**
 * The pages a brief rests on: every page the notes cite or name by address, and only pages the search
 * really returned, so an address the model made up never becomes a link.
 */
export function pickSources(blocks: Anthropic.Beta.BetaContentBlock[], notes: string, max = 12): Page[] {
  const found = new Map<string, string>();
  const used = new Map<string, string>();
  for (const b of blocks) {
    if (b.type === "web_search_tool_result" && Array.isArray(b.content)) {
      for (const r of b.content) if (webLink(r.url)) found.set(r.url, r.title || r.url);
    }
    if (b.type === "text") {
      for (const c of b.citations ?? []) if (c.type === "web_search_result_location" && c.url && webLink(c.url)) used.set(c.url, c.title ?? c.url);
    }
  }
  const named = new Set((notes.match(/https?:\/\/[^\s<>"'\])]+/g) ?? []).map((u) => u.replace(/[.,;:]+$/, "")));
  for (const [url, title] of found) if (named.has(url)) used.set(url, title);
  return [...used].slice(0, max).map(([url, title]) => ({ url, title }));
}
