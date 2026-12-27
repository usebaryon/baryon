"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { Address } from "viem";
import { useSearchParams } from "next/navigation";
import { useWalletClient } from "wagmi";
import { Lbl } from "@/components/Btn";
import { explorer } from "@/lib/chain";
import { ownerMessage } from "@/lib/message";
import { presetDetail, presets, type Preset } from "@/lib/presets";
import { fmtTokens, TIERS, TOKEN_CA } from "@/lib/tiers";
import { quickParse } from "@/lib/agents/quickparse";
import { MARKETS } from "@/lib/markets";
import { toast } from "./tx";
import { orderResult, type Fill } from "./fills";
import { checkRule, until, type RuleQuote, type RuleTrigger } from "@/lib/rules";
import { deskDueBy } from "@/lib/schedule";
import { noteFor, type BriefNote } from "./brief";
import { averageCost } from "@/lib/cost";
import { csvCell } from "@/lib/safe";
import { drifts, describeTargets, type HoldingValue } from "@/lib/rebalance";
import { PUSH_KEY } from "@/lib/push-shared";
import { PracticeOrders } from "./PracticeOrders";
import { Simulate } from "./Simulate";

type Order = {
  id: string;
  kind: "rule" | "dca" | "rebalance";
  text: string;
  symbol: string;
  side: "buy" | "sell";
  amount_usd: number;
  every_hours: number | null;
  cooldown_hours: number;
  trigger: RuleTrigger | null;
  last_fired_at: string | null;
  retry_at?: string | null;
  next_at: string | null;
  sell_all?: boolean;
  targets?: { symbol: string; pct: number }[] | null;
  band_pct?: number | null;
  active: boolean;
};

type DeskState = {
  quotes: (RuleQuote & { symbol: string })[] | null;
  notes: Map<string, BriefNote> | null;
  agentsOn: boolean;
  allowed: string[];
  remainingToday: number;
  idleUsd: number;
  holdings: HoldingValue[] | null;
  fills: Fill[] | null;
};

type Entry = { id: string; agent: "researcher" | "trader" | "saver"; kind: "note" | "trade" | "skip" | "error"; text: string; tx: string | null; at: string };

const AGENT_Q = { researcher: "q-r", trader: "q-g", saver: "q-b" } as const;

export function useSigner() {
  const { data: wallet } = useWalletClient();
  return useCallback(
    async (action: string, vault: string, detail: string) => {
      if (!wallet) throw new Error("Connect your wallet first.");
      const issuedAt = new Date().toISOString();
      const signature = await wallet.signMessage({ account: wallet.account, message: ownerMessage(action, vault, detail, issuedAt) });
      return { issuedAt, signature };
    },
    [wallet],
  );
}

const when = (iso: string) => new Date(iso).toLocaleString("en-US", { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "UTC" }) + " UTC";

/**
 * What the Trader will make of the text, worked out in the browser as it is typed, with the same
 * reader the server uses first. Anything it cannot read goes to the Trader model on signing.
 */
function usePreview(text: string, allowed: string[] | undefined, maxTrade: number | undefined) {
  return useMemo(() => {
    const t = text.trim();
    if (t.length < 6) return null;
    const p = quickParse(t);
    if (!p) {
      const named = MARKETS.find((m) => new RegExp(`\\b${m.symbol}\\b`, "i").test(t));
      return { tone: "pending" as const, agent: null, line: named ? "The Trader will read this order when you sign it." : "Name a stock from the list, like NVDA or SPY.", warn: null as string | null, parsed: null };
    }
    let warn: string | null = null;
    const open = p.kind === "rebalance";
    const sum = p.targets.reduce((x, t) => x + t.pct, 0);
    const closed = open ? p.targets.filter((t) => t.symbol !== "USDG" && allowed && !allowed.includes(t.symbol)).map((t) => t.symbol) : [];
    if (open && Math.abs(sum - 100) > 0.5) warn = `The percents add up to ${sum}%. Make them 100%.`;
    else if (!open && !p.sell_all && !(p.amount_usd >= 1 && p.amount_usd <= 100_000)) warn = "Give an amount between $1 and $100,000.";
    else if (closed.length) warn = `${closed.join(", ")} ${closed.length > 1 ? "are" : "is"} closed to the agents. Open ${closed.length > 1 ? "them" : "it"} under Limits, or the mix cannot be reached.`;
    else if (!open && allowed && !allowed.includes(p.symbol)) warn = `${p.symbol} is closed to the agents. Open it under Limits, or this order will wait.`;
    else if (!open && !p.sell_all && maxTrade && p.amount_usd > maxTrade) warn = `Above your size per trade: each fill is capped at $${maxTrade.toLocaleString("en-US")}.`;
    else if ((open || p.sell_all) && maxTrade) warn = `Each trade stays inside your size per trade ($${maxTrade.toLocaleString("en-US")}) and the daily budget.`;
    return {
      tone: warn && /between|add up/.test(warn) ? ("bad" as const) : ("ok" as const),
      agent: p.kind === "rule" ? ("Trader" as const) : ("Saver" as const),
      line: p.restatement,
      warn,
      parsed: p,
    };
  }, [text, allowed, maxTrade]);
}

export function Orders({
  vault,
  isOwner,
  onCount,
  allowed,
  maxTrade,
  fills,
  quotes = null,
  notes = null,
  agentsOn = true,
  remainingToday = Infinity,
  idleUsd = Infinity,
  holdings = null,
}: {
  vault: Address;
  isOwner: boolean;
  onCount?: (n: number) => void;
  allowed?: string[];
  maxTrade?: number;
  fills?: Fill[] | null;
  quotes?: (RuleQuote & { symbol: string })[] | null;
  notes?: Map<string, BriefNote> | null;
  agentsOn?: boolean;
  remainingToday?: number;
  idleUsd?: number;
  holdings?: HoldingValue[] | null;
}) {
  const desk: DeskState = { quotes, notes, agentsOn, allowed: allowed ?? [], remainingToday, idleUsd, holdings, fills: fills ?? null };
  const picks = useMemo(() => templates(allowed ?? [], maxTrade), [allowed, maxTrade]);
  const strategies = useMemo(() => presets(allowed ?? [], maxTrade), [allowed, maxTrade]);
  const [adding, setAdding] = useState<Preset["id"] | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const [confirmRemove, setConfirmRemove] = useState<string | null>(null);
  const sign = useSigner();
  const [orders, setOrders] = useState<Order[] | null>(null);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<{ ok: boolean; msg: string } | null>(null);

  const [tier, setTier] = useState<{ tier: string; balance: number; orders: number } | null>(null);

  const load = useCallback(() => {
    fetch(`/api/orders?vault=${vault}`)
      .then((r) => r.json())
      .then((d) => {
        const list: Order[] = d.orders ?? [];
        setOrders(list);
        onCount?.(list.filter((o) => !o.text.startsWith("[removed]")).length);
      })
      .catch(() => setOrders([]));
    fetch(`/api/tier?vault=${vault}`)
      .then((r) => r.json())
      .then((d) => setTier(typeof d.orders === "number" ? d : null))
      .catch(() => {});
  }, [vault, onCount]);
  useEffect(() => {
    load();
    // the desk moves "next" and "last filled" as it works: keep the cards current
    const id = setInterval(load, 60_000);
    return () => clearInterval(id);
  }, [load]);
  const preview = usePreview(text, allowed, maxTrade);

  const add = async () => {
    const t = text.trim();
    if (t.length < 6) return;
    setBusy(true);
    setNote(null);
    try {
      const { issuedAt, signature } = await sign("Add order", vault, t);
      setNote({ ok: true, msg: "The Trader is reading your order…" });
      const r = await fetch("/api/orders", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ vault, text: t, issuedAt, signature }) });
      const d = await r.json();
      if (!r.ok) throw new Error(d.error || "The order was not added.");
      setNote({ ok: true, msg: `Added: ${d.restatement}` });
      setText("");
      load();
    } catch (e) {
      const m = e instanceof Error ? e.message : String(e);
      setNote({ ok: false, msg: /reject|denied/i.test(m) ? "Signing was cancelled in your wallet." : m });
    } finally {
      setBusy(false);
    }
  };

  const addPreset = async (p: Preset) => {
    setAdding(p.id);
    setNote(null);
    try {
      const { issuedAt, signature } = await sign("Add preset", vault, presetDetail(p.name, p.texts));
      const r = await fetch("/api/orders/preset", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ vault, name: p.name, texts: p.texts, issuedAt, signature }) });
      const d = await r.json();
      if (!r.ok) throw new Error(d.error || "The preset was not added.");
      setNote({ ok: true, msg: `Added the ${p.name} preset: ${p.texts.length} order${p.texts.length > 1 ? "s" : ""}. Each one can be edited, paused or removed below.` });
      load();
    } catch (e) {
      const m = e instanceof Error ? e.message : String(e);
      setNote({ ok: false, msg: /reject|denied/i.test(m) ? "Signing was cancelled in your wallet." : m });
    } finally {
      setAdding(null);
    }
  };

  const act = async (o: Order, action: "pause" | "resume" | "remove") => {
    setNote(null);
    try {
      const { issuedAt, signature } = await sign(`${action} order`, vault, o.id);
      const r = await fetch(`/api/orders/${o.id}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action, issuedAt, signature }) });
      const d = await r.json();
      if (!r.ok) throw new Error(d.error);
      load();
    } catch (e) {
      const m = e instanceof Error ? e.message : String(e);
      setNote({ ok: false, msg: /reject|denied/i.test(m) ? "Signing was cancelled in your wallet." : m });
    }
  };

  const edit = async (o: Order, next: string) => {
    const t = next.trim();
    setNote(null);
    try {
      const { issuedAt, signature } = await sign("edit order", vault, `${o.id}\n${t}`);
      const r = await fetch(`/api/orders/${o.id}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: "edit", text: t, issuedAt, signature }) });
      const d = await r.json();
      if (!r.ok) throw new Error(d.error || "The order was not changed.");
      setNote({ ok: true, msg: `Changed: ${d.restatement}` });
      setEditing(null);
      load();
      return true;
    } catch (e) {
      const m = e instanceof Error ? e.message : String(e);
      setNote({ ok: false, msg: /reject|denied/i.test(m) ? "Signing was cancelled in your wallet." : m });
      return false;
    }
  };

  const csv = () => {
    const byId = new Map((orders ?? []).map((o) => [o.id, o.text.replace(/^\[removed\] /, "")]));
    const rows = [
      ["time_utc", "agent", "order", "side", "stock", "shares", "price_usdg", "usdg_paid_or_received", "desk_fee_usdg", "transaction"],
      ...(fills ?? []).map((f) => [f.at, f.agent, byId.get(f.order_id ?? "") ?? "", f.side, f.symbol, f.units, f.price.toFixed(6), f.usd.toFixed(6), f.fee.toFixed(6), f.tx ?? ""]),
    ];
    const blob = new Blob([rows.map((r) => r.map(csvCell).join(",")).join("\n")], { type: "text/csv" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `baryon-${vault.slice(0, 8).toLowerCase()}-fills.csv`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };

  const visible = (orders ?? []).filter((o) => !o.text.startsWith("[removed]"));

  return (
    <div id="orders" className="sheet scroll-mt-28 p-6 sm:p-8">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="display text-[24px]">Orders</h2>
        <div className="flex items-center gap-3">
          {tier && orders ? (
            <span className="data text-[12.5px] text-pencil">
              {orders.filter((o) => o.active).length} of {tier.orders} running
              {TOKEN_CA ? ` · ${tier.tier} tier` : ""}
            </span>
          ) : null}
          {fills?.length ? (
            <button type="button" onClick={csv} className="flex items-center gap-1.5 rounded-full bg-table px-3 py-1.5 text-[12.5px] font-semibold transition-colors hover:bg-rule" title="Every fill, with price, fee and transaction">
              <svg viewBox="0 0 16 16" width="12" height="12" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M8 2.5v8M4.5 7 8 10.5 11.5 7M3 13.5h10" />
              </svg>
              CSV
            </button>
          ) : null}
        </div>
      </div>
      {TOKEN_CA && tier && tier.tier !== "Desk" ? (
        <p className="mt-1 text-[13.5px] text-pencil">
          {(() => {
            const next = TIERS[TIERS.findIndex((t) => t.name === tier.tier) + 1];
            return next ? `Hold ${fmtTokens(next.min)} $BARYON in the owner wallet to run up to ${next.orders} orders.` : null;
          })()}{" "}
          <a className="link" href="/token">About the tiers</a>
        </p>
      ) : null}
      {isOwner ? (
        <PracticeOrders
          vault={vault}
          allowed={desk.allowed}
          room={tier && orders ? Math.max(0, tier.orders - orders.filter((o) => o.active).length) : null}
          onMoved={(msg) => {
            setNote({ ok: true, msg });
            load();
          }}
        />
      ) : null}
      {isOwner && strategies.length ? (
        <div className="mt-5">
          <p className="label">Start from a strategy</p>
          <ul className="mt-2.5 grid gap-2.5 md:grid-cols-3">
            {strategies.map((p) => (
              <li key={p.id} className={`${p.q} preset`}>
                <p className="flex items-center gap-2 text-[15px] font-semibold">
                  <i className="dot !h-1.5 !w-1.5" />
                  {p.name}
                  <span className="data ml-auto text-[11.5px] font-normal text-pencil">
                    {p.texts.length} order{p.texts.length > 1 ? "s" : ""}
                  </span>
                </p>
                <p className="mt-1 text-[13px] text-graphite/65">{p.blurb}</p>
                <ul className="mt-3 flex flex-col gap-1.5">
                  {p.texts.map((t) => (
                    <li key={t} className="preset-line">
                      {t}
                    </li>
                  ))}
                </ul>
                <div className="mt-auto pt-3.5">
                  <button type="button" className="preset-go" onClick={() => addPreset(p)} disabled={adding !== null} aria-busy={adding === p.id}>
                    {adding === p.id ? "Check your wallet…" : `Sign and add ${p.texts.length > 1 ? "all " + p.texts.length : "it"}`}
                  </button>
                </div>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      {isOwner ? (
        <div className="mt-6">
          <label htmlFor="order" className="text-[14px] text-graphite/70">
            Write an order in your own words. You sign it, so only you can add orders to this vault.
          </label>
          <div className="mt-3 flex flex-wrap gap-2" role="group" aria-label="Start from a template">
            {picks.map((t) => (
              <button key={t.name} type="button" onClick={() => setText(t.text)} title={t.text} className={`${t.q} template`} aria-pressed={text === t.text}>
                <i className="dot !h-1.5 !w-1.5" />
                <span className="font-semibold">{t.name}</span>
                <span className="template-hint">{t.hint}</span>
              </button>
            ))}
          </div>
          <textarea
            id="order"
            className="field mt-3 min-h-[96px] resize-y"
            maxLength={400}
            placeholder="Buy $50 of NVDA when it is 4% under its day average"
            value={text}
            onChange={(e) => setText(e.target.value)}
            aria-describedby="order-preview"
          />
          <div id="order-preview" aria-live="polite" className="min-h-0">
            {preview ? (
              <div
                className={`order-preview mt-2 flex flex-wrap items-center gap-x-2.5 gap-y-1 rounded-2xl px-4 py-3 text-[14px] ${preview.agent === "Saver" ? "q-b" : "q-g"} ${preview.tone === "pending" ? "bg-table text-graphite/70" : "bg-table"}`}
              >
                {preview.agent ? (
                  <span className="flex items-center gap-1.5">
                    <i className="dot !h-1.5 !w-1.5" />
                    <span className="label !text-graphite">{preview.agent}</span>
                  </span>
                ) : null}
                <span className={preview.agent ? "font-semibold" : ""}>{preview.line}</span>
                {preview.warn ? <span className={`basis-full text-[13px] ${preview.tone === "bad" ? "text-ink-r" : "text-graphite/70"}`}>{preview.warn}</span> : null}
              </div>
            ) : null}
          </div>
          {preview?.parsed && preview.tone !== "bad" ? <Simulate text={text.trim()} parsed={preview.parsed} vault={vault} /> : null}
          <div className="mt-3 flex flex-wrap items-center gap-3">
            <button className="btn btn-ink" onClick={add} disabled={busy || text.trim().length < 6 || preview?.tone === "bad"}>
              <Lbl>{busy ? "Working…" : "Sign and add order"}</Lbl>
            </button>
            <span className="text-[13.5px] text-graphite/65">Start from a template above, or write your own.</span>
          </div>
        </div>
      ) : null}
      {note ? <p role="status" className={`mt-3 text-[14px] ${note.ok ? "text-graphite/80" : "text-ink-r"}`}>{note.msg}</p> : null}

      <ul className="mt-6 flex flex-col gap-2.5">
        {orders === null ? (
          <li className="skeleton h-20 !rounded-2xl" />
        ) : visible.length === 0 ? (
          <li className="empty-state">
            <span className="empty-orbit" aria-hidden="true">
              <i className="q-r" />
              <i className="q-g" />
              <i className="q-b" />
            </span>
            <span className="font-semibold text-graphite">No orders yet</span>
            <span className="max-w-sm text-[14px] text-graphite/65">
              The agents only act on orders you write.{" "}
              {isOwner ? (
                <button type="button" className="link font-semibold text-graphite" onClick={() => setText(picks[0].text)}>
                  Start with a weekly buy
                </button>
              ) : null}
            </span>
          </li>
        ) : (
          visible.map((o) => (
            <li
              key={o.id}
              className={`${o.kind === "rule" ? "q-g" : "q-b"} relative flex flex-col gap-3 overflow-hidden rounded-2xl bg-table py-4 pl-6 pr-4 transition-opacity sm:flex-row sm:items-center sm:justify-between ${o.active ? "" : "opacity-55"}`}
            >
              <span className="absolute inset-y-3 left-0 w-1 rounded-r-full bg-[var(--q)]" aria-hidden="true" />
              <div className={`min-w-0 ${editing === o.id ? "flex-1" : ""}`}>
                <div className="flex items-center gap-2">
                  <span className="dot" />
                  <span className="label">
                    {o.kind === "rule" ? "Trader" : "Saver"}
                    {o.kind === "rebalance" ? " · target mix" : o.trigger?.kind === "below_cost" ? " · stop-loss" : o.trigger?.kind === "above_cost" ? " · take-profit" : ""}
                    {o.active ? "" : " · paused"}
                  </span>
                </div>
                {editing === o.id ? (
                  <EditOrder order={o} allowed={desk.allowed} maxTrade={maxTrade} onCancel={() => setEditing(null)} onSave={(t) => edit(o, t)} />
                ) : (
                  <>
                    <p className="mt-1">{o.text}</p>
                    {o.active ? <OrderStatus o={o} desk={desk} /> : null}
                    <p className="data mt-1 text-[12px] text-pencil">{o.last_fired_at ? `last filled ${when(o.last_fired_at)}` : "not filled yet"}</p>
                  </>
                )}
                {o.kind === "rebalance" ? (
                  <FillCount fills={(fills ?? []).filter((f) => f.order_id === o.id)} />
                ) : (
                  <FillHistory fills={(fills ?? []).filter((f) => f.order_id === o.id)} price={desk.quotes?.find((x) => x.symbol === o.symbol)?.price ?? null} />
                )}
              </div>
              {isOwner && editing !== o.id ? (
                <div className="flex shrink-0 flex-wrap gap-2 self-start text-[13px] font-semibold sm:self-center">
                  {confirmRemove === o.id ? (
                    <>
                      <span className="self-center text-[13px] font-normal text-graphite/70">Remove this order?</span>
                      <button
                        className="rounded-full bg-ink-r px-3.5 py-1.5 text-white transition-colors hover:bg-[#a51f42]"
                        onClick={() => {
                          setConfirmRemove(null);
                          act(o, "remove");
                        }}
                      >
                        Remove
                      </button>
                      <button className="rounded-full bg-white px-3.5 py-1.5 shadow-[inset_0_0_0_1px_var(--color-rule)] hover:bg-rule" onClick={() => setConfirmRemove(null)}>
                        Keep
                      </button>
                    </>
                  ) : (
                    <>
                      <button className="rounded-full bg-white px-3.5 py-1.5 shadow-[inset_0_0_0_1px_var(--color-rule)] transition-colors hover:bg-graphite hover:text-white" onClick={() => setEditing(o.id)}>
                        Edit
                      </button>
                      <button className="rounded-full bg-white px-3.5 py-1.5 shadow-[inset_0_0_0_1px_var(--color-rule)] transition-colors hover:bg-graphite hover:text-white" onClick={() => act(o, o.active ? "pause" : "resume")}>
                        {o.active ? "Pause" : "Resume"}
                      </button>
                      <button className="rounded-full px-3.5 py-1.5 text-ink-r transition-colors hover:bg-q-r hover:text-white" onClick={() => setConfirmRemove(o.id)}>
                        Remove
                      </button>
                    </>
                  )}
                </div>
              ) : null}
            </li>
          ))
        )}
      </ul>
    </div>
  );
}

/**
 * What the order is doing right now, read with the same check the desk uses: ready for the
 * next desk run, waiting on its condition (and how close), or held back by the vault.
 */
function OrderStatus({ o, desk }: { o: Order; desk: DeskState }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 30_000);
    return () => window.clearInterval(id);
  }, []);
  const next = `next desk check, within ${until(deskDueBy(now), now)}`;
  let tone: "ready" | "wait" | "held" = "wait";
  let text: string;
  let progress: number | null = null;
  const q = desk.quotes?.find((x) => x.symbol === o.symbol);
  if (o.kind === "rebalance") return <MixStatus o={o} desk={desk} now={now} next={next} />;

  if (!desk.agentsOn) {
    tone = "held";
    text = "Waits: the agents are switched off.";
  } else if (!desk.allowed.includes(o.symbol)) {
    tone = "held";
    text = `Waits: ${o.symbol} is closed to the agents. Open it under Limits.`;
  } else if (desk.remainingToday < 1) {
    tone = "held";
    text = `Waits: today's budget is used up. It starts over in ${until(Math.floor(now / 86_400_000) * 86_400_000 + 86_400_000, now)}.`;
  } else if (o.side === "sell" && o.sell_all && desk.holdings && !(desk.holdings.find((h) => h.name === o.symbol)?.usd ?? 0)) {
    text = `Waits: the vault holds no ${o.symbol} to sell yet.`;
  } else if (o.side === "buy" && desk.idleUsd < 1) {
    tone = "held";
    text = `Waits: no USDG in the vault to buy ${o.symbol} with.`;
  } else if (o.retry_at && Date.parse(o.retry_at) > now) {
    text = `The last try did not go through (the desk log says why). Trying again in ${until(Date.parse(o.retry_at), now)}.`;
  } else if (o.kind === "dca") {
    const due = o.next_at ? Date.parse(o.next_at) : now;
    if (due <= now) {
      tone = "ready";
      text = `Due now. Buys at the ${next}.`;
    } else text = `Next buy in ${until(due, now)}.`;
  } else if (o.last_fired_at && now - Date.parse(o.last_fired_at) < o.cooldown_hours * 3_600_000) {
    text = `Filled ${until(now, Date.parse(o.last_fired_at))} ago. Can fill again in ${until(Date.parse(o.last_fired_at) + o.cooldown_hours * 3_600_000, now)}.`;
  } else if (!o.trigger || !q) {
    text = "Reading the price…";
  } else {
    const cost = o.trigger.kind === "below_cost" || o.trigger.kind === "above_cost" ? (averageCost(desk.fills ?? [], o.symbol)?.avg ?? null) : null;
    const r = checkRule(o.trigger, o.symbol, { ...q, cost }, noteFor(desk.notes, o.symbol), desk.notes !== null);
    if (r.met) {
      tone = "ready";
      text = `Condition met. Fills at the ${next}.`;
    } else {
      text = r.waiting;
      progress = r.progress;
    }
  }

  return (
    <div className="mt-2 max-w-[30rem]">
      <p className={`flex items-start gap-2 text-[13px] ${tone === "ready" ? "text-ink-g" : tone === "held" ? "text-ink-r" : "text-graphite/75"}`}>
        <span className={`mt-[5px] shrink-0 ${tone === "ready" ? "desk-pulse" : `size-1.5 rounded-full ${tone === "held" ? "bg-ink-r" : "bg-pencil/60"}`}`} aria-hidden="true" />
        <span>{text}</span>
      </p>
      {progress !== null ? (
        <div className="mt-1.5 ml-3.5 h-1 overflow-hidden rounded-full bg-rule/70" role="meter" aria-label="How close the condition is" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(progress * 100)}>
          <div className="h-full rounded-full bg-[var(--q)] transition-[width] duration-700" style={{ width: `${Math.max(3, progress * 100)}%` }} />
        </div>
      ) : null}
    </div>
  );
}

/** Rewrite an order in place: same stock and direction, so its fills stay with it. */
function EditOrder({ order, allowed, maxTrade, onCancel, onSave }: { order: Order; allowed: string[]; maxTrade?: number; onCancel: () => void; onSave: (text: string) => Promise<boolean> }) {
  const [text, setText] = useState(order.text);
  const [busy, setBusy] = useState(false);
  const preview = usePreview(text, allowed, maxTrade);
  const p = quickParse(text.trim());
  const mismatch =
    p && (p.symbol !== order.symbol || p.side !== order.side)
      ? order.kind === "rebalance" || p.kind === "rebalance"
        ? "A target mix stays a target mix. To trade something else, add a new order."
        : `This order ${order.side === "buy" ? "buys" : "sells"} ${order.symbol}. To trade something else, add a new order.`
      : null;
  return (
    <div className="mt-2">
      <label htmlFor={`edit-${order.id}`} className="sr-only">
        Rewrite this order
      </label>
      <textarea id={`edit-${order.id}`} className="field min-h-[72px] resize-y !bg-white" maxLength={400} value={text} onChange={(e) => setText(e.target.value)} autoFocus />
      {preview ? (
        <p className={`mt-1.5 text-[13px] ${mismatch || preview.tone === "bad" ? "text-ink-r" : "text-graphite/75"}`}>
          {mismatch ?? (preview.agent ? `${preview.agent} · ${preview.line}` : preview.line)}
          {!mismatch && preview.warn ? ` ${preview.warn}` : ""}
        </p>
      ) : null}
      <div className="mt-2.5 flex gap-2">
        <button
          className="btn btn-ink !h-10 !px-4 text-[14px]"
          disabled={busy || text.trim().length < 6 || text.trim() === order.text || Boolean(mismatch) || preview?.tone === "bad"}
          onClick={async () => {
            setBusy(true);
            await onSave(text);
            setBusy(false);
          }}
        >
          <Lbl>{busy ? "Confirm in your wallet" : "Sign and save"}</Lbl>
        </button>
        <button className="btn btn-line !h-10 !px-4 text-[14px]" onClick={onCancel} disabled={busy}>
          <Lbl>Cancel</Lbl>
        </button>
      </div>
    </div>
  );
}

const units = (n: number) => n.toLocaleString("en-US", { maximumFractionDigits: 4 });
const money = (n: number) => n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** What one order has done so far: every fill, newest first, each linked to its transaction. */
function FillHistory({ fills, price }: { fills: Fill[]; price: number | null }) {
  const [open, setOpen] = useState(false);
  if (!fills.length) return null;
  const result = orderResult(fills, price);
  const bought = fills.filter((f) => f.side === "buy");
  const spent = bought.reduce((s, f) => s + f.usd, 0);
  const got = bought.reduce((s, f) => s + f.units, 0);
  const sold = fills.filter((f) => f.side === "sell").reduce((s, f) => s + f.usd, 0);
  return (
    <div className="mt-2">
      <button type="button" onClick={() => setOpen((x) => !x)} aria-expanded={open} className="data flex items-center gap-1.5 text-left text-[12px] font-semibold text-graphite/80 hover:text-graphite">
        {fills.length} {fills.length === 1 ? "fill" : "fills"}
        {spent ? ` · $${money(spent)} for ${units(got)} ${fills[0].symbol}` : ""}
        {sold ? ` · $${money(sold)} from sales` : ""}
        <svg viewBox="0 0 16 16" width="12" height="12" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className={`shrink-0 transition-transform duration-300 ${open ? "rotate-180" : ""}`} aria-hidden="true">
          <path d="m4 6 4 4 4-4" />
        </svg>
      </button>
      {result ? (
        <p className="mt-1 text-[12.5px] text-graphite/75">
          {result.side === "buy" ? `Worth $${money(result.worth)} now` : `Those shares are worth $${money(result.worth)} now`}
          {" · "}
          <span className={`data font-semibold ${Math.abs(result.usd) < 0.005 ? "text-graphite/75" : result.usd > 0 ? "text-ink-g" : "text-ink-r"}`}>
            {result.usd >= 0 ? "+" : "−"}${money(Math.abs(result.usd))} ({result.usd >= 0 ? "+" : "−"}
            {Math.abs(result.pct).toFixed(2)}%)
          </span>
          {result.side === "buy" ? " after fees" : " for selling"}
        </p>
      ) : null}
      {open ? (
        <ol className="data mt-2 flex flex-col gap-1.5 border-l-2 border-[var(--q)] pl-3 text-[12px]">
          {[...fills].reverse().map((f) => (
            <li key={f.id} className="flex flex-wrap items-baseline gap-x-2">
              <span className="text-pencil">{when(f.at)}</span>
              <span>
                {f.side === "buy" ? "Bought" : "Sold"} {units(f.units)} {f.symbol} at ${money(f.price)}
              </span>
              <span className="text-pencil">
                {f.side === "buy" ? `$${money(f.usd)} paid` : `$${money(f.usd)} received`}, ${money(f.fee)} fee
              </span>
              {f.tx ? (
                <a className="link" href={explorer(`tx/${f.tx}`)} target="_blank" rel="noreferrer">
                  tx
                </a>
              ) : null}
            </li>
          ))}
        </ol>
      ) : null}
    </div>
  );
}

/** "3 min ago", "yesterday", then a date: the log reads as a feed. */
function ago(iso: string, now: number) {
  const s = Math.max(0, (now - Date.parse(iso)) / 1000);
  if (s < 45) return "just now";
  if (s < 3600) return `${Math.round(s / 60)} min ago`;
  if (s < 86400) return `${Math.round(s / 3600)} h ago`;
  if (s < 172800) return "yesterday";
  if (s < 604800) return `${Math.floor(s / 86400)} days ago`;
  return new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
}

const FILTERS = [
  ["all", "All"],
  ["researcher", "Researcher"],
  ["trader", "Trader"],
  ["saver", "Saver"],
] as const;

/** Lets the owner get a browser notification for each trade while this tab sits in the background. */
function NotifySwitch() {
  const [state, setState] = useState<"unsupported" | "off" | "on" | "blocked" | null>(null);
  useEffect(() => {
    const read = () => {
      // with phone notifications set up, the switch under Price alerts covers this tab too
      if (!("Notification" in window) || (PUSH_KEY && "PushManager" in window)) return "unsupported" as const;
      if (Notification.permission === "denied") return "blocked" as const;
      return Notification.permission === "granted" && localStorage.getItem("baryon:notify") === "1" ? ("on" as const) : ("off" as const);
    };
    const id = window.setTimeout(() => setState(read()), 0);
    return () => window.clearTimeout(id);
  }, []);
  if (state === null || state === "unsupported") return null;
  if (state === "blocked") return <span className="text-[12.5px] text-pencil">Notifications are blocked in this browser&apos;s settings.</span>;
  return (
    <button
      type="button"
      aria-pressed={state === "on"}
      onClick={async () => {
        if (state === "on") {
          localStorage.setItem("baryon:notify", "0");
          setState("off");
          return;
        }
        const p = Notification.permission === "granted" ? "granted" : await Notification.requestPermission();
        if (p === "granted") {
          localStorage.setItem("baryon:notify", "1");
          setState("on");
        } else setState(p === "denied" ? "blocked" : "off");
      }}
      className={`flex items-center gap-2 rounded-full px-3 py-1.5 text-[12.5px] font-semibold transition-colors ${state === "on" ? "bg-graphite text-white" : "bg-table hover:bg-rule"}`}
    >
      <svg viewBox="0 0 16 16" width="13" height="13" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M4 11.5V7a4 4 0 0 1 8 0v4.5l1 1H3l1-1ZM6.5 14a1.6 1.6 0 0 0 3 0" />
      </svg>
      {state === "on" ? "Notifying this browser" : "Notify me of trades"}
    </button>
  );
}

export function DeskLog({ vault, onTrade }: { vault: Address; onTrade?: () => void }) {
  const [entries, setEntries] = useState<Entry[] | null>(null);
  const [who, setWho] = useState<(typeof FILTERS)[number][0]>("all");
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(id);
  }, []);
  const seen = useRef<Set<string> | null>(null);
  const onTradeRef = useRef(onTrade);
  useEffect(() => {
    onTradeRef.current = onTrade;
  }, [onTrade]);
  useEffect(() => {
    seen.current = null;
    const load = () =>
      fetch(`/api/council?vault=${vault}`)
        .then((r) => r.json())
        .then((d) => {
          const list: Entry[] = d.entries ?? [];
          const before = seen.current;
          // trades that landed while the page was open: say so, and refresh the vault
          if (before) {
            const fresh = list.filter((e) => (e.kind === "trade" || (e.kind === "note" && e.text.startsWith("Price alert"))) && !before.has(e.id)).reverse();
            for (const e of fresh) {
              const title = e.kind === "note" ? e.text.split(":")[0] : `${e.agent === "saver" ? "Saver" : "Trader"}: ${e.text.split(":")[0]}`;
              toast({ tone: "done", title, hash: (e.tx as `0x${string}` | null) ?? null });
              // the tab is in the background and the owner asked for it
              if (document.hidden && "Notification" in window && Notification.permission === "granted" && localStorage.getItem("baryon:notify") === "1") {
                new Notification(title, { body: "BARYON desk", tag: e.id, icon: "/icon.svg" });
              }
            }
            if (fresh.some((e) => e.kind === "trade")) onTradeRef.current?.();
          }
          seen.current = new Set(list.map((e) => e.id));
          setEntries(list);
        })
        .catch(() => setEntries((x) => x ?? []));
    load();
    const id = setInterval(load, 30_000);
    return () => clearInterval(id);
  }, [vault]);

  return (
    <div className="sheet p-6 sm:p-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="display text-[24px]">Desk log</h2>
        {entries?.length ? (
          <div className="flex flex-wrap gap-1.5" role="group" aria-label="Show entries from">
            {FILTERS.map(([k, label]) => {
              const n = k === "all" ? entries.length : entries.filter((e) => e.agent === k).length;
              return (
                <button
                  key={k}
                  type="button"
                  aria-pressed={who === k}
                  onClick={() => setWho(k)}
                  disabled={k !== "all" && n === 0}
                  className={`${k === "all" ? "" : AGENT_Q[k]} flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[12.5px] font-semibold transition-colors disabled:opacity-40 ${who === k ? "bg-graphite text-white" : "bg-table hover:bg-rule"}`}
                >
                  {k !== "all" ? <i className="dot !h-1.5 !w-1.5" /> : null}
                  {label}
                  <span className={`data text-[11px] ${who === k ? "text-white/70" : "text-pencil"}`}>{n}</span>
                </button>
              );
            })}
          </div>
        ) : null}
      </div>
      <div className="mt-1 flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <p className="text-[14px] text-graphite/65">Every note, trade and skipped trade, with its reason.</p>
        <NotifySwitch />
      </div>
      <ol className="relative mt-6 pl-7 before:absolute before:bottom-2 before:left-[5px] before:top-2 before:w-[2px] before:rounded-full before:bg-[linear-gradient(var(--color-l-r),var(--color-l-g),var(--color-l-b))] before:opacity-40">
        {entries === null ? (
          <li className="skeleton h-16 !rounded-2xl" />
        ) : entries.length === 0 ? (
          <li className="py-2 text-graphite/65">Nothing yet. The log fills as the agents work.</li>
        ) : (
          entries.filter((e) => who === "all" || e.agent === who).map((e) => (
            <li key={e.id} className={`relative pb-5 last:pb-0 ${AGENT_Q[e.agent]}`}>
              <span className="dot absolute -left-[27px] top-[7px] ring-4 ring-sheet" />
              <div className="flex flex-wrap items-baseline gap-x-3">
                <span className="label !text-graphite">{e.agent}</span>
                <time dateTime={e.at} title={when(e.at)} className="data text-[11.5px] text-pencil">
                  {ago(e.at, now)}
                </time>
                {e.kind !== "note" ? (
                  <span
                    className={`data rounded-full px-2 py-0.5 text-[11px] ${e.kind === "trade" ? "bg-q-g/10 text-ink-g" : e.kind === "error" ? "bg-q-r/10 text-ink-r" : "bg-table text-pencil"}`}
                  >
                    {e.kind === "trade" ? "traded" : e.kind === "skip" ? "waited" : "error"}
                  </span>
                ) : null}
              </div>
              <p className="mt-0.5 text-[15px]">{e.text}</p>
              {e.tx ? (
                <a className="link data text-[12px]" href={explorer(`tx/${e.tx}`)} target="_blank" rel="noreferrer">
                  {e.tx.slice(0, 10)}…
                </a>
              ) : null}
            </li>
          ))
        )}
      </ol>
    </div>
  );
}

/**
 * Ready orders the owner can start from, written with the stocks open to the agents and amounts
 * inside the size per trade. Clicking one only fills the box: nothing is signed until the owner does.
 */
function templates(allowed: string[], maxTrade?: number) {
  const a = allowed[0] ?? "NVDA";
  const b = allowed.find((s) => s !== a) ?? (a === "SPY" ? "QQQ" : "SPY");
  const amt = (n: number) => Math.max(1, Math.floor(Math.min(n, maxTrade && maxTrade >= 1 ? maxTrade : n)));
  return [
    { name: "Weekly buy", hint: "Saver", q: "q-b", text: `Buy $${amt(25)} of ${b} every week` },
    { name: "Buy the dip", hint: "Trader", q: "q-g", text: `Buy $${amt(50)} of ${a} when it drops 4%` },
    { name: "Take profit", hint: "Trader", q: "q-g", text: `Sell $${amt(50)} of ${a} when it is 15% above what I paid` },
    { name: "Stop-loss", hint: "Trader", q: "q-g", text: `Stop-loss 8% on ${a}` },
    { name: "Follow the brief", hint: "Trader", q: "q-g", text: `Buy $${amt(50)} of ${a} whenever the Researcher says accumulate` },
    { name: "Target mix", hint: "Saver", q: "q-b", text: `Keep 40% ${a}, 30% ${b}, 30% USDG` },
  ];
}

/** A target mix: each named asset against its target, and what the Saver will do next. */
function MixStatus({ o, desk, now, next }: { o: Order; desk: DeskState; now: number; next: string }) {
  const targets = o.targets ?? [];
  const band = o.band_pct ?? 5;
  const priced = desk.holdings !== null && targets.every((t) => t.symbol === "USDG" || desk.quotes?.some((q) => q.symbol === t.symbol));
  const { total, rows } = priced ? drifts(desk.holdings!, targets) : { total: 0, rows: [] };
  const worst = rows.reduce((m, r) => Math.max(m, Math.abs(r.now - r.target)), 0);
  const closed = targets.filter((t) => t.symbol !== "USDG" && !desk.allowed.includes(t.symbol)).map((t) => t.symbol);
  let tone: "ready" | "wait" | "held" = "wait";
  let text: string;
  if (!desk.agentsOn) {
    tone = "held";
    text = "Waits: the agents are switched off.";
  } else if (closed.length) {
    tone = "held";
    text = `Waits: ${closed.join(", ")} ${closed.length > 1 ? "are" : "is"} closed to the agents. Open ${closed.length > 1 ? "them" : "it"} under Limits.`;
  } else if (!priced) text = "Reading the vault…";
  else if (total < 1) {
    tone = "held";
    text = "Waits: nothing in the vault yet. Deposit USDG and the Saver builds the mix.";
  } else if (o.retry_at && Date.parse(o.retry_at) > now) text = `The last try did not go through (the desk log says why). Trying again in ${until(Date.parse(o.retry_at), now)}.`;
  else if (worst < band) text = `In balance: every asset is within ${band} points of its target (furthest off by ${worst.toFixed(1)}).`;
  else if (desk.remainingToday < 1) {
    tone = "held";
    text = `Drifted ${worst.toFixed(1)} points, but today's budget is used up. It starts over in ${until(Math.floor(now / 86_400_000) * 86_400_000 + 86_400_000, now)}.`;
  } else if (o.last_fired_at && now - Date.parse(o.last_fired_at) < o.cooldown_hours * 3_600_000) {
    text = `Drifted ${worst.toFixed(1)} points. Next rebalancing trade in ${until(Date.parse(o.last_fired_at) + o.cooldown_hours * 3_600_000, now)}.`;
  } else {
    tone = "ready";
    text = `Drifted ${worst.toFixed(1)} points. The Saver trades back at the ${next}.`;
  }
  return (
    <div className="mt-2 max-w-[30rem]">
      <p className={`flex items-start gap-2 text-[13px] ${tone === "ready" ? "text-ink-g" : tone === "held" ? "text-ink-r" : "text-graphite/75"}`}>
        <span className={`mt-[5px] shrink-0 ${tone === "ready" ? "desk-pulse" : `size-1.5 rounded-full ${tone === "held" ? "bg-ink-r" : "bg-pencil/60"}`}`} aria-hidden="true" />
        <span>{text}</span>
      </p>
      {rows.length ? (
        <ul className="mix mt-2.5 ml-3.5 grid gap-1.5" aria-label={`Target mix: ${describeTargets(targets)}`}>
          {rows.map((r) => (
            <li key={r.symbol} className="grid grid-cols-[3.4rem_1fr_6.2rem] items-center gap-2.5 text-[12px]">
              <span className="font-semibold">{r.symbol}</span>
              <span className="mix-track" aria-hidden="true">
                <span className="mix-now" style={{ width: `${Math.min(100, r.now)}%` }} />
                <span className="mix-goal" style={{ left: `${r.target}%` }} />
              </span>
              <span className="data text-right text-pencil">
                {r.now.toFixed(1)}% <span className="text-graphite/40">/ {r.target}%</span>
              </span>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

/** A target mix trades many stocks, so its card counts the trades instead of a single result. */
function FillCount({ fills }: { fills: Fill[] }) {
  if (!fills.length) return null;
  const bought = fills.filter((f) => f.side === "buy").reduce((s, f) => s + f.usd, 0);
  const sold = fills.filter((f) => f.side === "sell").reduce((s, f) => s + f.usd, 0);
  return (
    <p className="data mt-2 text-[12px] text-pencil">
      {fills.length} rebalancing {fills.length === 1 ? "trade" : "trades"} · bought ${money(bought)} · sold ${money(sold)}
    </p>
  );
}

const BOT = process.env.NEXT_PUBLIC_TELEGRAM_BOT?.replace(/^@/, "");

/** Lets the owner link a Telegram chat by signing the code the bot gave them. */
export function TelegramLink({ vault, isOwner }: { vault: Address; isOwner: boolean }) {
  const sign = useSigner();
  const fromUrl = useSearchParams().get("tg")?.toUpperCase() ?? "";
  const [typed, setTyped] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<{ ok: boolean; msg: string } | null>(null);
  const code = (typed ?? fromUrl).trim().toUpperCase();

  if (!BOT && !fromUrl) return null;

  const link = async () => {
    setBusy(true);
    setNote(null);
    try {
      const s = await sign("Link Telegram", vault, `Code ${code}`);
      const r = await fetch("/api/telegram/link", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ vault, code, ...s }) });
      const d = await r.json();
      if (!r.ok) throw new Error(d.error || "Could not link the chat.");
      setNote({ ok: true, msg: "Linked. The chat gets every trade, skip and error from now on." });
      setTyped("");
    } catch (e) {
      setNote({ ok: false, msg: e instanceof Error ? e.message.split("\n")[0] : String(e) });
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className={`sheet p-6 ${fromUrl ? "ring-2 ring-q-b/60" : ""}`} aria-labelledby="tg-title">
      <h2 id="tg-title" className="display text-[22px]">Follow in Telegram</h2>
      <p className="mt-1.5 text-[14px] text-pencil">
        {BOT ? (
          <>
            Send <span className="data">/link</span> to{" "}
            <a className="link" href={`https://t.me/${BOT}`} target="_blank" rel="noreferrer">
              @{BOT}
            </a>
            , then sign the code here. Signing proves you own the vault and moves nothing.
          </>
        ) : (
          "Sign the code from the bot. Signing proves you own the vault and moves nothing."
        )}
      </p>
      {isOwner ? (
        <form
          className="mt-3 flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (code.length === 8) link();
          }}
        >
          <label htmlFor="tg-code" className="sr-only">Code from the bot</label>
          <input id="tg-code" className="field data min-h-[44px] flex-1 uppercase" placeholder="CODE" maxLength={8} value={code} onChange={(e) => setTyped(e.target.value)} />
          <button className="btn btn-ink" disabled={busy || code.length !== 8}>
            <Lbl>{busy ? "Signing" : "Sign and link"}</Lbl>
          </button>
        </form>
      ) : (
        <p className="mt-3 text-[13.5px] text-pencil">Connect the owner wallet to link a chat.</p>
      )}
      {note ? <p className={`mt-2 text-[13.5px] ${note.ok ? "text-ink-g" : "text-ink-r"}`}>{note.msg}</p> : null}
    </section>
  );
}
