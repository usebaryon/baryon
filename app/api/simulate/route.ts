import { isAddress } from "viem";
import { quickParse } from "@/lib/agents/quickparse";
import { clientIp, rateLimited } from "@/lib/auth";
import { averageCost } from "@/lib/cost";
import { priceHistory } from "@/lib/history";
import type { RuleStance, RuleTrigger } from "@/lib/rules";
import { simulate } from "@/lib/simulate";
import { listBriefs, listFills, type Fill } from "@/lib/store";

/**
 * Runs an order the owner is writing over the pool's own price record. Read-only: nothing is
 * signed, stored or traded. Orders the quick reader cannot read are not run (no model call here).
 */
export async function POST(req: Request) {
  if (await rateLimited(`sim:${clientIp(req)}`, 40, 600_000)) return Response.json({ error: "Too many tests in a row. Wait a few minutes." }, { status: 429 });
  const body = await req.json().catch(() => null);
  const text = typeof body?.text === "string" ? body.text.trim().slice(0, 400) : "";
  const p = text.length >= 6 ? quickParse(text) : null;
  if (!p) return Response.json({ error: "Write the order in one of the usual shapes to test it, like a template." }, { status: 422 });
  if (p.kind === "rebalance") return Response.json({ result: { ok: false, reason: "A target mix depends on the whole vault, so it is not run over the past." } });

  const trigger: RuleTrigger | null =
    p.kind !== "rule"
      ? null
      : p.trigger_kind === "stance"
        ? { kind: "stance", value: p.trigger_stance as RuleStance }
        : p.trigger_kind === "none"
          ? null
          : ({ kind: p.trigger_kind, value: p.trigger_value } as RuleTrigger);

  try {
    const [{ points, days }, briefs, fills] = await Promise.all([
      priceHistory(p.symbol),
      trigger?.kind === "stance" ? listBriefs(60) : Promise.resolve([]),
      (trigger?.kind === "below_cost" || trigger?.kind === "above_cost") && typeof body?.vault === "string" && isAddress(body.vault) ? listFills(body.vault) : Promise.resolve([]),
    ]);
    const stances = new Map<string, RuleStance>();
    for (const b of briefs) {
      const n = b.notes.find((x) => x.symbol === p.symbol);
      if (n) stances.set(b.id, n.stance);
    }
    const cost = averageCost(
      fills.filter((e) => e.fill).map((e) => ({ ...(e.fill as Fill), at: e.at })),
      p.symbol,
    )?.avg;
    const result = simulate(
      { kind: p.kind, side: p.side, amount_usd: p.amount_usd, sell_all: p.sell_all, trigger, every_hours: p.every_hours, cooldown_hours: p.cooldown_hours },
      points,
      { stances, cost: cost ?? null },
    );
    // a small price line for the chart: every fourth hour is plenty at this size
    const line = points.filter((_, i) => i % 4 === 0 || i === points.length - 1).map((x) => [x.t, Math.round(x.price * 100) / 100]);
    return Response.json({ symbol: p.symbol, days, stanceDays: stances.size, result, line });
  } catch (e) {
    console.error("simulate:", e);
    return Response.json({ error: "The pool did not answer. Try again in a moment." }, { status: 502 });
  }
}
