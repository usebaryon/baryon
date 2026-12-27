import "server-only";
import { tellVault } from "../notify";
import { type Address, BaseError, createWalletClient, erc20Abi, formatUnits, getAddress, http, HttpRequestError, keccak256, parseAbi, parseEventLogs, TimeoutError, toHex } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { vaultAbi } from "../abi";
import { publicClient, robinhood, RPC_URL, UNISWAP, USDG, USDG_DECIMALS } from "../chain";
import { bySymbol, type Market } from "../markets";
import { getQuotes, type Quote } from "../prices";
import { addCouncil, getOrder, latestBrief, listActiveOrders, listFills, patchOrder, pruneGuards, type Agent, type Brief, type Fill, type Order } from "../store";
import { snapshotVault, vaultHoldings } from "./value";
import { checkRule } from "../rules";
import { averageCost, type CostFill } from "../cost";
import { rebalanceStep } from "../rebalance";
import { safeError } from "../safe";
import { describeOrder, describeTrigger } from "./trader";

const quoterAbi = parseAbi([
  "function quoteExactInputSingle((address tokenIn, address tokenOut, uint256 amountIn, uint24 fee, uint160 sqrtPriceLimitX96) params) returns (uint256 amountOut, uint160, uint32, uint256)",
]);

const ROLE: Record<"trader" | "saver", number> = { trader: 2, saver: 3 };
const FILL_SLIPPAGE_BPS = 50n; // the executor asks for at most 0.5% under the live quote

export function executorAccount() {
  const pk = process.env.EXECUTOR_PRIVATE_KEY;
  if (!pk) return null;
  return privateKeyToAccount((pk.startsWith("0x") ? pk : `0x${pk}`) as `0x${string}`);
}

export type VaultState = {
  address: Address;
  owner: Address;
  executor: Address;
  maxTrade: bigint;
  dailyCap: bigint;
  maxSlippageBps: number;
  remainingToday: bigint;
  usd: bigint;
};

export async function readVault(address: Address): Promise<VaultState> {
  const v = { address, abi: vaultAbi } as const;
  const [owner, executor, limits, remaining, usd] = await publicClient.multicall({
    allowFailure: false,
    contracts: [
      { ...v, functionName: "owner" },
      { ...v, functionName: "executor" },
      { ...v, functionName: "limits" },
      { ...v, functionName: "remainingToday" },
      { address: USDG, abi: erc20Abi, functionName: "balanceOf", args: [address] },
    ],
  });
  const [maxTrade, dailyCap, maxSlippageBps] = limits as readonly [bigint, bigint, number];
  return {
    address,
    owner: owner as Address,
    executor: executor as Address,
    maxTrade,
    dailyCap,
    maxSlippageBps,
    remainingToday: remaining as bigint,
    usd: usd as bigint,
  };
}

async function quote(tokenIn: Address, tokenOut: Address, amountIn: bigint, fee: number) {
  const { result } = await publicClient.simulateContract({
    address: UNISWAP.quoter,
    abi: quoterAbi,
    functionName: "quoteExactInputSingle",
    args: [{ tokenIn, tokenOut, amountIn, fee, sqrtPriceLimitX96: 0n }],
  });
  return result[0];
}

/** A trade that was sent but whose result could not be read. It may well have gone through, so it is not sent again. */
class Unconfirmed extends Error {
  constructor(readonly hash: `0x${string}` | null) {
    super("The transaction was sent, but the chain did not confirm it in time.");
  }
}

/** One swap inside a vault, signed by the executor. The vault itself enforces every limit. */
export async function executeTrade(opts: {
  vault: Address;
  market: Market;
  buy: boolean;
  amountIn: bigint;
  agent: "trader" | "saver";
  reason: string;
}) {
  const account = executorAccount();
  if (!account) throw new Error("No executor key is set.");
  const { vault, market, buy, amountIn } = opts;
  const [tokenIn, tokenOut] = buy ? [USDG, market.token] : [market.token, USDG];
  const feeBps = BigInt((await publicClient.readContract({ address: vault, abi: vaultAbi, functionName: "feeBps" })) as number);
  const swapIn = buy ? amountIn - (amountIn * feeBps) / 10_000n : amountIn;
  const live = await quote(tokenIn, tokenOut, swapIn, market.fee);
  const minOut = (live * (10_000n - FILL_SLIPPAGE_BPS)) / 10_000n;
  const memo = keccak256(toHex(opts.reason));

  const wallet = createWalletClient({ account, chain: robinhood, transport: http(RPC_URL) });
  const { request } = await publicClient.simulateContract({
    account,
    address: vault,
    abi: vaultAbi,
    functionName: "trade",
    args: [market.token, buy, amountIn, minOut, ROLE[opts.agent], memo],
  });
  const hash = await wallet.writeContract(request).catch((e) => {
    // the connection broke while sending: the chain may have taken it all the same
    if (e instanceof BaseError && e.walk((x) => x instanceof HttpRequestError || x instanceof TimeoutError)) throw new Unconfirmed(null);
    throw e;
  });
  const receipt = await publicClient.waitForTransactionReceipt({ hash, timeout: 60_000 }).catch(() => {
    throw new Unconfirmed(hash);
  });
  if (receipt.status !== "success") throw new Error(`Transaction ${hash} reverted.`);

  // the fill as the vault itself reported it
  const ev = parseEventLogs({ abi: vaultAbi, eventName: "Traded", logs: receipt.logs }).find((l) => l.address.toLowerCase() === vault.toLowerCase());
  let fill: Fill | null = null;
  if (ev) {
    const a = ev.args as { buy: boolean; amountIn: bigint; amountOut: bigint; fee: bigint };
    const fee = Number(formatUnits(a.fee, USDG_DECIMALS));
    if (a.buy) {
      const units = Number(formatUnits(a.amountOut, 18));
      const paid = Number(formatUnits(a.amountIn, USDG_DECIMALS));
      fill = { symbol: market.symbol, side: "buy", units, usd: paid, fee, price: units ? (paid - fee) / units : 0 };
    } else {
      const units = Number(formatUnits(a.amountIn, 18));
      const got = Number(formatUnits(a.amountOut, USDG_DECIMALS));
      fill = { symbol: market.symbol, side: "sell", units, usd: got - fee, fee, price: units ? got / units : 0 };
    }
  }
  return { hash, fill };
}

// ------------------------------------------------------------------ the desk run

const usd = (n: bigint) => Number(formatUnits(n, USDG_DECIMALS));
const toUsdUnits = (n: number) => BigInt(Math.floor(n * 10 ** USDG_DECIMALS));

function triggerMet(o: Order, q: Quote, brief: Brief | null, cost: number | null): string | null {
  if (!o.trigger) return null;
  const today = new Date().toISOString().slice(0, 10);
  const n = brief?.id === today ? brief.notes.find((x) => x.symbol === o.symbol) : undefined;
  const r = checkRule(o.trigger, o.symbol, { ...q, cost }, n ? { stance: n.stance, reason: n.reason } : null);
  return r.met ? r.reason : null;
}

/** The vault's agent fills, oldest first, read once per vault per run (for stop-loss and take-profit). */
async function vaultFills(vault: string): Promise<CostFill[]> {
  const rows = await listFills(vault);
  return rows.filter((e) => e.fill).map((e) => ({ ...(e.fill as Fill), at: e.at }));
}

/** Writes a desk log entry and tells the chats and phones that follow the vault. */
async function log(e: Parameters<typeof addCouncil>[0]) {
  const entry = await addCouncil(e);
  await tellVault(entry);
  return entry;
}

/** Whether an order still stands as this run read it. */
async function unchanged(o: Order) {
  const cur = await getOrder(o.id);
  return Boolean(cur?.active) && cur!.text === o.text;
}

type RunReport = { checked: number; filled: number; skipped: number; errors: number; unpriced: number };

/** Walks every active order once. Called by the cron every 15 minutes. */
export async function runDesk(): Promise<RunReport> {
  const report: RunReport = { checked: 0, filled: 0, skipped: 0, errors: 0, unpriced: 0 };
  const account = executorAccount();
  if (!account) return report;

  const [orders, quotes, brief] = await Promise.all([listActiveOrders(), getQuotes(), latestBrief()]);
  const vaults = new Map<string, VaultState | null>();
  const fillsOf = new Map<string, CostFill[]>();
  const traded = new Set<string>();
  const now = Date.now();

  for (const o of orders) {
    report.checked++;
    if (o.kind === "rebalance") {
      const r = await rebalance(o, { account, quotes, vaults, now });
      if (r === "filled") {
        report.filled++;
        traded.add(o.vault);
      } else if (r === "skipped") report.skipped++;
      else if (r === "error") report.errors++;
      continue;
    }
    const agent: Agent = o.kind === "dca" ? "saver" : "trader";
    const market = bySymbol(o.symbol);
    const q = quotes.find((x) => x.symbol === o.symbol);
    if (!market || !q || q.price <= 0) {
      // no price this run (the pool read failed): looked at again on the next run
      report.unpriced++;
      continue;
    }

    // Is it due?
    if (o.retry_at && Date.parse(o.retry_at) > now) continue;
    let why: string | null;
    if (o.kind === "dca") {
      if (o.next_at && Date.parse(o.next_at) > now) continue;
      why = `scheduled buy, every ${o.every_hours}h`;
    } else {
      if (o.last_fired_at && now - Date.parse(o.last_fired_at) < o.cooldown_hours * 3_600_000) continue;
      let cost: number | null = null;
      if (o.trigger?.kind === "below_cost" || o.trigger?.kind === "above_cost") {
        if (!fillsOf.has(o.vault)) fillsOf.set(o.vault, await vaultFills(o.vault).catch(() => []));
        cost = averageCost(fillsOf.get(o.vault)!, o.symbol)?.avg ?? null;
      }
      why = triggerMet(o, q, brief, cost);
      if (!why) continue;
    }

    // Can this vault take it?
    if (!vaults.has(o.vault)) {
      vaults.set(o.vault, await readVault(getAddress(o.vault)).catch(() => null));
    }
    const v = vaults.get(o.vault);
    const skip = async (text: string) => {
      report.skipped++;
      await log({ vault: o.vault, agent, kind: "skip", text, tx: null, order_id: o.id });
      // A skipped scheduled buy is tried again within a day, not a whole period later,
      // so switching the agents back on or topping up the vault does not lose a week.
      if (o.kind === "dca") await patchOrder(o.id, { next_at: new Date(now + Math.min(o.every_hours ?? 24, 24) * 3_600_000).toISOString() });
      else await patchOrder(o.id, { retry_at: new Date(now + o.cooldown_hours * 3_600_000).toISOString() });
    };
    if (!v) continue;
    if (v.executor.toLowerCase() !== account.address.toLowerCase()) {
      await skip(`Agents are switched off for this vault, so "${o.text}" waited.`);
      continue;
    }

    // "sell all": every share held, worth this much now, still inside the size and daily limits
    let held: bigint | null = null;
    if (o.side === "sell") held = (await publicClient.readContract({ address: market.token, abi: erc20Abi, functionName: "balanceOf", args: [v.address] })) as bigint;
    const heldUsd = held === null ? 0 : (Number(formatUnits(held, 18)) * q.price);
    let want = toUsdUnits(o.sell_all ? Math.min(heldUsd, o.amount_usd || Infinity) : o.amount_usd);
    if (want > v.maxTrade) want = v.maxTrade;
    if (want > v.remainingToday) want = v.remainingToday;
    if (o.sell_all && held === 0n) {
      await skip(`The vault holds no ${o.symbol} to sell.`);
      continue;
    }
    if (want < toUsdUnits(1)) {
      await skip(`Today's budget is used up, so ${o.side === "buy" ? "buying" : "selling"} ${o.symbol} waits for tomorrow.`);
      continue;
    }

    let amountIn: bigint;
    if (o.side === "buy") {
      if (v.usd < want) want = v.usd;
      if (want < toUsdUnits(1)) {
        await skip(`Not enough USDG in the vault to buy ${o.symbol}.`);
        continue;
      }
      amountIn = want;
    } else {
      const all = held ?? 0n;
      const shares = BigInt(Math.floor((usd(want) / q.price) * 1e18));
      // a sale worth (nearly) everything held takes every share, so no dust is left behind
      amountIn = shares > all || (o.sell_all && Number(formatUnits(shares, 18)) * q.price >= heldUsd - 0.01) ? all : shares;
      if (amountIn === 0n) {
        await skip(`The vault holds no ${o.symbol} to sell.`);
        continue;
      }
    }

    const verb = o.side === "buy" ? `Bought $${usd(amountIn).toFixed(2)} of ${o.symbol}` : `Sold ${o.symbol}`;
    const reason =
      o.kind === "dca"
        ? `${verb}: ${why}. Order: "${o.text}"`
        : `${verb}: ${why} (rule: ${describeTrigger(o.trigger)}). Order: "${o.text}"`;
    // the owner may have paused, edited or removed it since this run began
    if (!(await unchanged(o))) continue;
    // Marked as done before the trade is sent: if the run dies halfway, the order waits instead of trading twice.
    await patchOrder(o.id, o.kind === "dca" ? { last_fired_at: new Date(now).toISOString(), next_at: new Date(now + (o.every_hours ?? 24) * 3_600_000).toISOString(), retry_at: null } : { last_fired_at: new Date(now).toISOString(), retry_at: null });
    let done: Awaited<ReturnType<typeof executeTrade>>;
    try {
      done = await executeTrade({ vault: v.address, market, buy: o.side === "buy", amountIn, agent: agent as "trader" | "saver", reason });
    } catch (e) {
      report.errors++;
      if (e instanceof Unconfirmed) {
        // counted as spent, so the vault's next order is not sized on money that may be gone
        v.remainingToday -= o.side === "buy" ? amountIn : want;
        if (o.side === "buy") v.usd -= amountIn;
        await log({ vault: o.vault, agent, kind: "error", text: `Sent "${o.text}", but the chain did not confirm it in time. It is not sent again; check the vault on the explorer.`, tx: e.hash, order_id: o.id });
        continue;
      }
      await patchOrder(o.id, { last_fired_at: o.last_fired_at, next_at: o.next_at, retry_at: new Date(now + 3_600_000).toISOString() });
      await log({ vault: o.vault, agent, kind: "error", text: `Could not fill "${o.text}": ${safeError(e)} Trying again in an hour.`, tx: null, order_id: o.id });
      continue;
    }
    report.filled++;
    traded.add(o.vault);
    v.remainingToday -= o.side === "buy" ? amountIn : want;
    if (o.side === "buy") v.usd -= amountIn;
    await log({ vault: o.vault, agent, kind: "trade", text: reason, tx: done.hash, order_id: o.id, fill: done.fill });
  }
  // the value chart: one point an hour for every vault with orders, and one after each trade
  for (const vault of new Set(orders.map((o) => o.vault))) {
    await snapshotVault(getAddress(vault), quotes, traded.has(vault)).catch(() => null);
  }
  await pruneGuards().catch(() => null);
  return report;
}

/**
 * Target allocation, run by the Saver: when an asset of the named mix has drifted past the band,
 * one trade back toward the targets (sales first), at most once an hour, inside the vault's limits.
 * In band, nothing is written: the order simply waits.
 */
async function rebalance(
  o: Order,
  ctx: { account: ReturnType<typeof executorAccount> & object; quotes: Quote[]; vaults: Map<string, VaultState | null>; now: number },
): Promise<"filled" | "skipped" | "error" | "idle"> {
  const { now } = ctx;
  if (o.retry_at && Date.parse(o.retry_at) > now) return "idle";
  if (o.last_fired_at && now - Date.parse(o.last_fired_at) < o.cooldown_hours * 3_600_000) return "idle";
  const targets = o.targets ?? [];
  if (!targets.length) return "idle";
  // every named stock needs a price this run
  if (targets.some((t) => t.symbol !== "USDG" && !(ctx.quotes.find((q) => q.symbol === t.symbol)?.price ?? 0))) return "idle";

  if (!ctx.vaults.has(o.vault)) ctx.vaults.set(o.vault, await readVault(getAddress(o.vault)).catch(() => null));
  const v = ctx.vaults.get(o.vault);
  if (!v) return "idle";
  const skip = async (text: string) => {
    await log({ vault: o.vault, agent: "saver", kind: "skip", text, tx: null, order_id: o.id });
    await patchOrder(o.id, { retry_at: new Date(now + 24 * 3_600_000).toISOString() });
    return "skipped" as const;
  };
  const holdings = await vaultHoldings(v.address, ctx.quotes);
  const cap = Math.min(usd(v.maxTrade), usd(v.remainingToday), o.amount_usd || Infinity);
  const step = rebalanceStep(holdings, targets, o.band_pct ?? 5, cap);
  if (!step) {
    // out of band but nothing can move: say why once a day; in band: wait quietly
    const anyOut = rebalanceStep(holdings, targets, o.band_pct ?? 5, Infinity);
    if (anyOut && cap < 1) return skip(`The mix has drifted, but today's budget is used up. Rebalancing waits for tomorrow.`);
    return "idle";
  }
  if (v.executor.toLowerCase() !== ctx.account.address.toLowerCase()) return skip(`Agents are switched off for this vault, so rebalancing waited.`);
  const market = bySymbol(step.symbol);
  const q = ctx.quotes.find((x) => x.symbol === step.symbol);
  if (!market || !q) return "idle";

  let amountIn: bigint;
  if (step.side === "buy") amountIn = toUsdUnits(step.usd);
  else {
    const held = (await publicClient.readContract({ address: market.token, abi: erc20Abi, functionName: "balanceOf", args: [v.address] })) as bigint;
    const shares = BigInt(Math.floor((step.usd / q.price) * 1e18));
    amountIn = shares > held ? held : shares;
  }
  if (amountIn === 0n) return "idle";
  const verb = step.side === "buy" ? `Bought $${step.usd.toFixed(2)} of ${step.symbol}` : `Sold $${step.usd.toFixed(2)} of ${step.symbol}`;
  const reason = `${verb} to rebalance: ${step.reason} (rule: ${describeOrder(o)}). Order: "${o.text}"`;
  if (!(await unchanged(o))) return "idle";
  await patchOrder(o.id, { last_fired_at: new Date(now).toISOString(), retry_at: null });
  let done: Awaited<ReturnType<typeof executeTrade>>;
  try {
    done = await executeTrade({ vault: v.address, market, buy: step.side === "buy", amountIn, agent: "saver", reason });
  } catch (e) {
    if (e instanceof Unconfirmed) {
      v.remainingToday -= toUsdUnits(step.usd);
      if (step.side === "buy") v.usd -= amountIn;
      await log({ vault: o.vault, agent: "saver", kind: "error", text: "Sent a rebalancing trade, but the chain did not confirm it in time. It is not sent again this hour; check the vault on the explorer.", tx: e.hash, order_id: o.id });
      return "error";
    }
    await patchOrder(o.id, { last_fired_at: o.last_fired_at, retry_at: new Date(now + 3_600_000).toISOString() });
    await log({ vault: o.vault, agent: "saver", kind: "error", text: `Could not rebalance: ${safeError(e)} Trying again in an hour.`, tx: null, order_id: o.id });
    return "error";
  }
  v.remainingToday -= toUsdUnits(step.usd);
  if (step.side === "buy") v.usd -= amountIn;
  await log({ vault: o.vault, agent: "saver", kind: "trade", text: reason, tx: done.hash, order_id: o.id, fill: done.fill });
  return "filled";
}
