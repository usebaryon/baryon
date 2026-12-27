import type Anthropic from "@anthropic-ai/sdk";
import { getAddress, isAddress } from "viem";
import { streamChat } from "@/lib/agents/chat";
import { chatBudgetSpent, clientIp, rateLimited } from "@/lib/auth";
import { hasClaude } from "@/lib/claude";

export const maxDuration = 60;

export async function POST(req: Request) {
  if (!hasClaude()) return Response.json({ error: "The desk is offline right now. Try again later." }, { status: 503 });
  const ip = clientIp(req);
  if (await rateLimited(`chat:${ip}`, 30, 3_600_000)) {
    return Response.json({ error: "You have sent a lot of messages this hour. Try again later." }, { status: 429 });
  }
  // a ceiling for the whole site, so the model bill has a known top
  if (await chatBudgetSpent()) {
    return Response.json({ error: "The desk has answered all it can today. Try again tomorrow." }, { status: 429 });
  }

  const body = await req.json().catch(() => null);
  const raw: unknown[] = Array.isArray(body?.messages) ? body.messages.slice(-12) : [];
  const history: Anthropic.Beta.BetaMessageParam[] = raw
    .filter((m): m is { role: "user" | "assistant"; content: string } =>
      typeof m === "object" && m !== null && ((m as { role: unknown }).role === "user" || (m as { role: unknown }).role === "assistant") && typeof (m as { content: unknown }).content === "string",
    )
    .map((m) => ({ role: m.role, content: m.content.slice(0, 2000) }));
  while (history.length && history[0].role !== "user") history.shift();
  if (!history.length || history[history.length - 1].role !== "user") {
    return Response.json({ error: "Write a message first." }, { status: 400 });
  }
  const vault = typeof body?.vault === "string" && isAddress(body.vault) ? getAddress(body.vault) : null;

  const stream = await streamChat(vault, history);
  const encoder = new TextEncoder();
  const out = new ReadableStream({
    async start(controller) {
      try {
        for await (const event of stream) {
          if (event.type === "content_block_delta" && event.delta.type === "text_delta") {
            controller.enqueue(encoder.encode(event.delta.text));
          }
        }
        const final = await stream.finalMessage();
        if (final.stop_reason === "refusal") controller.enqueue(encoder.encode("\n\nThe desk can't help with that one."));
      } catch {
        controller.enqueue(encoder.encode("\n\nThe desk lost the connection. Send the message again."));
      } finally {
        controller.close();
      }
    },
  });
  return new Response(out, { headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" } });
}
