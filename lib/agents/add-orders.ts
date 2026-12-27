import "server-only";
import { rateLimited } from "../auth";
import { AgentRefused, hasClaude } from "../claude";
import { vaultTier } from "../holder";
import { addCouncil, listOrders, saveOrder, type Order } from "../store";
import { quickParse } from "./quickparse";
import { parseOrder, toOrder } from "./trader";

type Result = { ok: true; orders: Order[] } | { ok: false; error: string; status: number };
const fail = (status: number, error: string): Result => ({ ok: false, error, status });

/**
 * Adds several orders to a vault under one owner signature, already checked by the caller.
 * All or nothing: every line must read cleanly before any order is saved. With `model`, a line the
 * desk's own parser cannot read goes to the Trader model, as a typed order does.
 */
export async function addOrders(input: { vault: string; texts: string[]; label: string; model?: boolean }): Promise<Result> {
  const { vault, texts, label, model } = input;
  if (await rateLimited(`order:${vault}`, 20, 3_600_000)) return fail(429, "Too many orders this hour. Try again later.");

  const [{ tier }, current] = await Promise.all([vaultTier(vault), listOrders(vault)]);
  const free = Math.max(0, tier.orders - current.filter((o) => o.active).length);
  if (texts.length > free) {
    return fail(409, `That is ${texts.length} order${texts.length > 1 ? "s" : ""} and the ${tier.name} tier has room for ${free} more. Pause or remove some first.`);
  }

  const made: { order: Order; restatement: string }[] = [];
  for (const t of texts) {
    let parsed = quickParse(t);
    if (!parsed && model && hasClaude()) {
      try {
        parsed = await parseOrder(t);
      } catch (e) {
        return fail(502, `"${t}": ${e instanceof AgentRefused ? e.message : "The Trader could not read that order. Try different words."}`);
      }
    }
    const order = parsed ? toOrder(parsed, vault, t) : "The desk could not read this line.";
    if (typeof order === "string") return fail(422, `"${t}": ${order}`);
    made.push({ order, restatement: parsed!.restatement });
  }
  for (const { order } of made) await saveOrder(order);
  await addCouncil({
    vault,
    agent: made.some((m) => m.order.kind === "rule") ? "trader" : "saver",
    kind: "note",
    text: `${label}: ${made.map((m) => m.restatement).join("; ")}`,
    tx: null,
  });
  return { ok: true, orders: made.map((m) => m.order) };
}
