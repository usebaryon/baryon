import "server-only";
import { formatEther } from "viem";
import { executorAccount } from "./agents/desk";
import { publicClient } from "./chain";
import { hasClaude } from "./claude";
import { MARKETS } from "./markets";
import { getQuotes } from "./prices";
import { DESK_EVERY_MIN, DESK_WINDOW_MIN, deskDueBy, nextResearchRun } from "./schedule";
import { latestBrief, listRunDays, listRuns, type Run } from "./store";
import { uptime, type Uptime } from "./uptime";

export type Health = "ok" | "late" | "down" | "idle";
export type Part = { name: string; health: Health; line: string; detail?: string };

export type DeskStatus = {
  overall: Health;
  checkedAt: number;
  parts: Part[];
  desk: Run[];
  research: Run[];
  nextDesk: number;
  nextResearch: number;
  executor: { address: string; eth: number | null } | null;
  block: { number: number; at: number } | null;
  pools: { answered: number; total: number };
  brief: string | null;
  uptime: Uptime;
};

const LOW_GAS_ETH = 0.002; // enough for a few dozen trades on Robinhood Chain; below this the desk says so
const ago = (t: number, now: number) => {
  const m = Math.max(0, Math.round((now - t) / 60_000));
  if (m < 1) return "just now";
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  return h < 48 ? `${h} h ago` : `${Math.round(h / 24)} days ago`;
};

/** Everything the status page shows, read live from the store, the chain and the pools. */
export async function deskStatus(): Promise<DeskStatus> {
  const now = Date.now();
  const account = executorAccount();
  const [desk, research, days, brief, quotes, block, eth] = await Promise.all([
    listRuns("desk", 48).catch(() => [] as Run[]),
    listRuns("research", 10).catch(() => [] as Run[]),
    listRunDays("desk").catch(() => []),
    latestBrief().catch(() => null),
    getQuotes().catch(() => []),
    publicClient
      .getBlock()
      .then((b) => ({ number: Number(b.number), at: Number(b.timestamp) * 1000 }))
      .catch(() => null),
    account
      ? publicClient
          .getBalance({ address: account.address })
          .then((w) => Number(formatEther(w)))
          .catch(() => null)
      : Promise.resolve(null),
  ]);

  const parts: Part[] = [];

  // the desk cron
  const last = desk[0];
  // two runs can sit a slot and a window apart; past that, plus the length of a run, one is late
  const lateAfter = (DESK_EVERY_MIN + DESK_WINDOW_MIN + 5) * 60_000;
  if (!last) parts.push({ name: "Desk runs", health: "idle", line: "No run recorded yet.", detail: `It runs every ${DESK_EVERY_MIN} minutes once switched on.` });
  else if (!last.ok) parts.push({ name: "Desk runs", health: "down", line: `The last run failed ${ago(Date.parse(last.at), now)}.`, detail: String(last.report.error ?? "") || undefined });
  else if (now - Date.parse(last.at) > lateAfter) parts.push({ name: "Desk runs", health: "late", line: `Last run ${ago(Date.parse(last.at), now)}, later than its ${DESK_EVERY_MIN}-minute rhythm.` });
  else {
    const r = last.report;
    parts.push({ name: "Desk runs", health: "ok", line: `Ran ${ago(Date.parse(last.at), now)}: ${r.checked ?? 0} orders checked, ${r.filled ?? 0} filled.` });
  }

  // the executor's gas
  if (!account) parts.push({ name: "Executor gas", health: "idle", line: "No executor set yet, so the agents cannot trade." });
  else if (eth === null) parts.push({ name: "Executor gas", health: "late", line: "Could not read the executor's balance just now." });
  else parts.push({ name: "Executor gas", health: eth < LOW_GAS_ETH ? "down" : "ok", line: `${eth.toFixed(4)} ETH for gas${eth < LOW_GAS_ETH ? ": low, trades may stop until it is topped up" : ""}.` });

  // the pools
  const answered = quotes.filter((q) => q.price > 0).length;
  parts.push({
    name: "Price pools",
    health: answered === MARKETS.length ? "ok" : answered > 0 ? "late" : "down",
    line: `${answered} of ${MARKETS.length} pools answered${answered < MARKETS.length ? ". Orders on the others wait for the next run" : ""}.`,
  });

  // the chain
  if (!block) parts.push({ name: "Robinhood Chain", health: "down", line: "The chain did not answer." });
  else parts.push({ name: "Robinhood Chain", health: now - block.at > 5 * 60_000 ? "late" : "ok", line: `Block ${block.number.toLocaleString("en-US")}, ${ago(block.at, now)}.` });

  // the Researcher
  if (!hasClaude()) parts.push({ name: "Researcher", health: "idle", line: "Not writing briefs yet." });
  else if (research[0] && !research[0].ok) parts.push({ name: "Researcher", health: "down", line: `The last brief failed ${ago(Date.parse(research[0].at), now)}.` });
  else parts.push({ name: "Researcher", health: brief ? "ok" : "idle", line: brief ? `Latest brief: ${brief.id}.` : "No brief yet." });

  const healths = parts.map((p) => p.health);
  // the desk counts as started only once it has run and has an executor to trade with
  const started = parts[0].health !== "idle" && parts[1].health !== "idle";
  const overall: Health = healths.includes("down") ? "down" : healths.includes("late") ? "late" : started ? "ok" : "idle";
  return {
    overall,
    checkedAt: now,
    parts,
    desk,
    research,
    nextDesk: deskDueBy(now),
    nextResearch: nextResearchRun(now),
    executor: account ? { address: account.address, eth } : null,
    block,
    pools: { answered, total: MARKETS.length },
    brief: brief?.id ?? null,
    uptime: uptime(days, now, DESK_EVERY_MIN, DESK_WINDOW_MIN + 5),
  };
}
