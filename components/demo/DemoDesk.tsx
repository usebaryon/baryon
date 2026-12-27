"use client";

import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { Lbl } from "@/components/Btn";
import { useQuotes } from "@/components/quotes";
import { Roll } from "@/components/Roll";
import { LiveDot, Price } from "@/components/Tape";
import { Allocation } from "@/components/app/ui";
import { DEMO_LIMITS, DEMO_MAX_ORDERS, DEMO_START, demoValue, newDemo, type DemoOrder, type DemoState } from "@/lib/demo";
import { MARKETS } from "@/lib/markets";
import { PRACTICE_EVENT as EVENT, PRACTICE_KEY as KEY } from "@/lib/practice";
import { presets } from "@/lib/presets";

const RUN_EVERY = 15 * 60_000;

// the practice vault lives in this browser only: a tiny store over localStorage, shared by every tab
function subscribe(cb: () => void) {
  window.addEventListener("storage", cb);
  window.addEventListener(EVENT, cb);
  return () => {
    window.removeEventListener("storage", cb);
    window.removeEventListener(EVENT, cb);
  };
}
const read = () => localStorage.getItem(KEY);
function write(s: DemoState | null) {
  if (s) localStorage.setItem(KEY, JSON.stringify(s));
  else localStorage.removeItem(KEY);
  window.dispatchEvent(new Event(EVENT));
}

const money = (n: number) => `$${n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const signed = (n: number) => `${n >= 0 ? "+" : "−"}${money(Math.abs(n))}`;
const ago = (iso: string, now: number) => {
  if (!now) return "";
  const m = Math.round((now - Date.parse(iso)) / 60_000);
  return m < 1 ? "just now" : m < 60 ? `${m} min ago` : m < 2880 ? `${Math.round(m / 60)} h ago` : `${Math.round(m / 1440)} days ago`;
};
const AGENT = { trader: { q: "q-g", name: "Trader" }, saver: { q: "q-b", name: "Saver" }, desk: { q: "q-idle", name: "Desk" } } as const;

type Added = DemoOrder & { restatement?: string };

export function DemoDesk() {
  const raw = useSyncExternalStore(subscribe, read, () => null);
  const ready = useSyncExternalStore(subscribe, () => true, () => false);
  const state = useMemo<DemoState | null>(() => {
    if (!raw) return null;
    try {
      return JSON.parse(raw) as DemoState;
    } catch {
      return null;
    }
  }, [raw]);
  const { quotes, failed, live } = useQuotes();
  const [text, setText] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [note, setNote] = useState<{ ok: boolean; msg: string } | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);
  const [now, setNow] = useState(0); // set after mount: a clock read during prerender would be frozen into the page
  const running = useRef(false);

  const s = state;
  const strategies = useMemo(() => presets(MARKETS.map((m) => m.symbol), DEMO_LIMITS.maxTrade), []);
  const value = useMemo(() => (s && quotes ? demoValue(s, quotes) : null), [s, quotes]);

  const start = () => {
    write(newDemo(Date.now()));
    setNote(null);
  };

  const run = useCallback(
    async (quiet = false) => {
      const cur = read();
      if (!cur || running.current) return;
      running.current = true;
      if (!quiet) setBusy("run");
      try {
        const r = await fetch("/api/demo/run", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ state: JSON.parse(cur) }) });
        const d = await r.json();
        if (!r.ok) throw new Error(d.error || "The desk did not run.");
        write(d.state);
        if (!quiet) setNote({ ok: true, msg: d.filled ? `The desk made ${d.filled} practice trade${d.filled > 1 ? "s" : ""}${d.skipped ? ` and skipped ${d.skipped}` : ""}.` : d.skipped ? `Nothing filled; ${d.skipped} skipped. See the log.` : "Nothing is due at these prices." });
      } catch (e) {
        if (!quiet) setNote({ ok: false, msg: e instanceof Error ? e.message : "The desk did not run." });
      } finally {
        running.current = false;
        if (!quiet) setBusy(null);
      }
    },
    [],
  );

  // while the page is open the practice desk keeps the real desk's rhythm: a run every 15 minutes
  useEffect(() => {
    const tick = () => {
      setNow(Date.now());
      const cur = read();
      if (!cur) return;
      try {
        const { last_run, orders } = JSON.parse(cur) as DemoState;
        if (orders.length && (!last_run || Date.now() - Date.parse(last_run) >= RUN_EVERY)) void run(true);
      } catch {
        // a damaged entry is left for the reset button
      }
    };
    const first = setTimeout(tick, 0);
    const id = setInterval(tick, 30_000);
    return () => {
      clearTimeout(first);
      clearInterval(id);
    };
  }, [run]);

  const add = async (texts: string[], key: string) => {
    if (!s) return;
    if (s.orders.length + texts.length > DEMO_MAX_ORDERS) {
      setNote({ ok: false, msg: `A practice vault holds up to ${DEMO_MAX_ORDERS} orders. Remove one first.` });
      return;
    }
    setBusy(key);
    setNote(null);
    try {
      const r = await fetch("/api/demo/order", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ texts }) });
      const d = await r.json();
      if (!r.ok) throw new Error(d.error || "The order was not added.");
      const cur = read();
      const base: DemoState = cur ? JSON.parse(cur) : s;
      write({ ...base, orders: [...base.orders, ...(d.orders as Added[])] });
      if (key === "text") setText("");
      setNote({ ok: true, msg: texts.length > 1 ? `Added ${texts.length} orders. Run the desk to see what they do now.` : `Added: ${d.orders[0].restatement}` });
    } catch (e) {
      setNote({ ok: false, msg: e instanceof Error ? e.message : "The order was not added." });
    } finally {
      setBusy(null);
    }
  };

  const remove = (id: string) => {
    const cur = read();
    if (!cur) return;
    const base: DemoState = JSON.parse(cur);
    write({ ...base, orders: base.orders.filter((o) => o.id !== id) });
  };

  if (!ready) return <div className="skeleton h-[420px] !rounded-[28px]" />;

  if (!s) {
    return (
      <section className="practice-start">
        <div className="max-w-[38rem]">
          <p className="label">Practice vault</p>
          <h2 className="mt-3 text-[clamp(26px,3vw,38px)] font-semibold leading-[1.1]">Try the desk with {money(DEMO_START)} of pretend USDG.</h2>
          <p className="mt-3 text-[15.5px] text-graphite/70">
            Write orders the way you would for a real vault. The desk checks them at live Robinhood Chain pool prices and records what it would trade, fee included. No wallet, no transaction. It is kept in this browser only.
          </p>
          <div className="mt-7 flex flex-wrap items-center gap-3">
            <button className="btn btn-ink" onClick={start}>
              <Lbl>Open a practice vault</Lbl>
            </button>
            <a className="btn btn-line" href="/app">
              <Lbl>Open a real vault</Lbl>
            </a>
          </div>
        </div>
        <dl className="practice-facts">
          <div>
            <dt className="label">Per trade</dt>
            <dd className="data mt-1 text-[20px]">{money(DEMO_LIMITS.maxTrade)}</dd>
          </div>
          <div>
            <dt className="label">Per day</dt>
            <dd className="data mt-1 text-[20px]">{money(DEMO_LIMITS.dailyCap)}</dd>
          </div>
          <div>
            <dt className="label">Desk fee</dt>
            <dd className="data mt-1 text-[20px]">0.20%</dd>
          </div>
        </dl>
      </section>
    );
  }

  const total = value?.total ?? null;
  const change = value?.change ?? null;
  const parts = value ? [{ name: "USDG", value: s.cash }, ...value.rows.map((r) => ({ name: r.symbol, value: r.usd }))] : [];
  const nextIn = s.last_run ? Math.max(0, Math.ceil((Date.parse(s.last_run) + RUN_EVERY - now) / 60_000)) : null;

  return (
    <div className="flex flex-col gap-6">
      <section className="sheet p-6 sm:p-8" aria-label="Practice vault value">
        <div className="flex flex-wrap items-end justify-between gap-6">
          <div className="min-w-0">
            <p className="label flex items-center gap-2">
              <span className="practice-tag">Practice</span> Value at live prices <LiveDot on={live} />
            </p>
            <p className="data mt-2 text-[clamp(36px,5vw,56px)] leading-none tracking-tight">{total === null ? (failed ? "–" : <span className="skeleton inline-block h-[0.9em] w-56 align-middle" />) : <Roll text={money(total)} />}</p>
            <p className="data mt-2.5 text-[14px]">
              {change === null ? null : (
                <span className={change >= 0 ? "text-ink-g" : "text-ink-r"}>
                  {signed(change)} ({((change / DEMO_START) * 100).toFixed(2)}%)
                </span>
              )}
              <span className="text-pencil"> since {money(DEMO_START)} on {new Date(s.started_at).toLocaleDateString("en-US", { month: "short", day: "numeric" })}</span>
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            <button className="btn btn-ink" onClick={() => run(false)} disabled={busy !== null || !s.orders.length} aria-busy={busy === "run"}>
              <Lbl>{busy === "run" ? "Running…" : "Run the desk now"}</Lbl>
            </button>
            <button
              className="btn btn-line"
              onClick={() => {
                if (!confirmReset) {
                  setConfirmReset(true);
                  setTimeout(() => setConfirmReset(false), 4000);
                  return;
                }
                write(null);
                setConfirmReset(false);
                setNote(null);
              }}
            >
              <Lbl>{confirmReset ? "Tap again to reset" : "Reset"}</Lbl>
            </button>
          </div>
        </div>
        <p className="mt-4 text-[13px] text-pencil">
          {s.last_run ? `Last run ${ago(s.last_run, now)}.` : "Not run yet."} {s.orders.length ? (nextIn === null ? "It runs on its own every 15 minutes while this page is open." : `Next run on its own in ${nextIn} min while this page is open.`) : "Add an order to start."}
        </p>
        {parts.length > 1 || (parts[0] && parts[0].value > 0) ? (
          <div className="mt-6">
            <Allocation parts={parts} />
          </div>
        ) : null}
        {note ? (
          <p role="status" className={`mt-4 text-[14px] ${note.ok ? "text-graphite/80" : "text-ink-r"}`}>
            {note.msg}
          </p>
        ) : null}
      </section>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,7fr)_minmax(0,5fr)] lg:items-start">
        <section className="sheet p-6 sm:p-8" aria-labelledby="practice-orders">
          <div className="flex items-baseline justify-between gap-3">
            <h2 id="practice-orders" className="text-[18px] font-semibold">
              Orders
            </h2>
            <span className="data text-[12.5px] text-pencil">
              {s.orders.length} of {DEMO_MAX_ORDERS}
            </span>
          </div>

          {s.orders.length ? (
            <ul className="mt-4 flex flex-col gap-2">
              {(s.orders as Added[]).map((o) => (
                <li key={o.id} className={`practice-order ${o.kind === "rule" ? "q-g" : "q-b"}`}>
                  <i className="dot !h-1.5 !w-1.5 shrink-0" />
                  <span className="min-w-0 flex-1">
                    <span className="block text-[14.5px] font-semibold">{o.restatement ?? o.text}</span>
                    <span className="data mt-0.5 block text-[12px] text-pencil">
                      {o.kind === "rule" ? "Trader" : "Saver"}
                      {o.last_fired_at ? ` · last fired ${ago(o.last_fired_at, now)}` : ""}
                    </span>
                  </span>
                  <button type="button" className="practice-x" onClick={() => remove(o.id)} aria-label={`Remove: ${o.restatement ?? o.text}`}>
                    <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true">
                      <path d="M4 4l8 8M12 4l-8 8" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
                    </svg>
                  </button>
                </li>
              ))}
            </ul>
          ) : null}

          {s.orders.length ? (
            <p className="mt-3.5 text-[13.5px] text-graphite/70">
              Happy with them?{" "}
              <a className="link font-semibold text-graphite" href="/app#orders">
                Move them to a real vault
              </a>{" "}
              with one signature.
            </p>
          ) : null}

          <p className="label mt-7">Start from a strategy</p>
          <ul className="mt-2.5 grid gap-2.5 md:grid-cols-3">
            {strategies.map((p) => (
              <li key={p.id} className={`${p.q} preset`}>
                <p className="flex items-center gap-2 text-[15px] font-semibold">
                  <i className="dot !h-1.5 !w-1.5" />
                  {p.name}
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
                  <button type="button" className="preset-go" onClick={() => add(p.texts, p.id)} disabled={busy !== null} aria-busy={busy === p.id}>
                    {busy === p.id ? "Adding…" : `Add ${p.texts.length > 1 ? "all " + p.texts.length : "it"}`}
                  </button>
                </div>
              </li>
            ))}
          </ul>

          <label htmlFor="practice-text" className="mt-7 block text-[14px] text-graphite/70">
            Or write one in your own words.
          </label>
          <textarea
            id="practice-text"
            className="field mt-2.5 min-h-[88px] resize-y"
            maxLength={400}
            placeholder="Buy $50 of NVDA when it is 4% under its day average"
            value={text}
            onChange={(e) => setText(e.target.value)}
          />
          <button className="btn btn-ink mt-3" onClick={() => add([text.trim()], "text")} disabled={busy !== null || text.trim().length < 6}>
            <Lbl>{busy === "text" ? "Reading…" : "Add to practice vault"}</Lbl>
          </button>
        </section>

        <div className="flex flex-col gap-6">
          <section className="sheet p-6 sm:p-7" aria-labelledby="practice-held">
            <h2 id="practice-held" className="text-[18px] font-semibold">
              Holdings
            </h2>
            <table className="mt-4 w-full text-[13.5px]">
              <tbody className="data divide-y divide-rule">
                <tr>
                  <td className="py-2.5 font-semibold">USDG</td>
                  <td className="py-2.5 text-right text-pencil">pretend</td>
                  <td className="py-2.5 text-right">{money(s.cash)}</td>
                </tr>
                {(value?.rows ?? []).map((r) => (
                  <tr key={r.symbol}>
                    <td className="py-2.5 font-semibold">{r.symbol}</td>
                    <td className="py-2.5 text-right text-pencil">{r.units.toFixed(4)} sh</td>
                    <td className="py-2.5 text-right">
                      <Price value={r.usd} format={money} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>

          <section className="sheet p-6 sm:p-7" aria-labelledby="practice-log">
            <h2 id="practice-log" className="text-[18px] font-semibold">
              Desk log
            </h2>
            {s.log.length ? (
              <ol className="mt-4 flex flex-col gap-3">
                {s.log.slice(0, 14).map((e) => (
                  <li key={e.id} className={`${AGENT[e.agent].q} flex gap-3 text-[13.5px]`}>
                    <i className="dot mt-[7px] !h-1.5 !w-1.5 shrink-0" />
                    <span className="min-w-0">
                      <span className={e.kind === "skip" ? "text-graphite/60" : ""}>{e.text}</span>
                      <span className="data mt-0.5 block text-[11.5px] text-pencil">
                        {AGENT[e.agent].name} · {ago(e.at, now)}
                      </span>
                    </span>
                  </li>
                ))}
              </ol>
            ) : (
              <p className="mt-3 text-[14px] text-graphite/65">Every practice trade and skip shows here, with the price it used.</p>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
