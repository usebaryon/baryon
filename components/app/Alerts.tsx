"use client";

import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import type { Address } from "viem";
import { Lbl } from "@/components/Btn";
import { alertHit, cleanAlert, describeAlert, MAX_ALERTS, type AlertKind, type AlertSpec } from "@/lib/alert-rules";
import { MARKETS } from "@/lib/markets";
import { deviceDetail, PUSH_KEY } from "@/lib/push-shared";
import type { RuleQuote } from "@/lib/rules";
import { useSigner } from "./Orders";

type Alert = AlertSpec & { id: string; created_at: string; fired_at: string | null; active: boolean };
const KINDS: { id: AlertKind; label: string; unit: "$" | "%" }[] = [
  { id: "below", label: "goes under", unit: "$" },
  { id: "above", label: "goes over", unit: "$" },
  { id: "drop", label: "drops below its day average by", unit: "%" },
  { id: "rise", label: "rises above its day average by", unit: "%" },
];
const SYMBOLS = MARKETS.map((m) => m.symbol);
const said = (e: unknown) => {
  const m = e instanceof Error ? e.message : String(e);
  return /reject|denied/i.test(m) ? "Signing was cancelled in your wallet." : m.split("\n")[0];
};
const day = (iso: string) => new Date(iso).toLocaleString("en-US", { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "UTC" }) + " UTC";
const post = async (url: string, body: unknown) => {
  const r = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(d.error || "That did not go through. Try again.");
  return d;
};

/** Price alerts for this vault, and the switch that sends them (and every trade) to this device. */
export function Alerts({ vault, isOwner, quotes }: { vault: Address; isOwner: boolean; quotes: (RuleQuote & { symbol: string })[] | null }) {
  const sign = useSigner();
  const [list, setList] = useState<Alert[] | null>(null);
  const [symbol, setSymbol] = useState(SYMBOLS[0]);
  const [kind, setKind] = useState<AlertKind>("below");
  const [value, setValue] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [note, setNote] = useState<{ ok: boolean; msg: string } | null>(null);

  const load = useCallback(() => {
    fetch(`/api/alerts?vault=${vault}`)
      .then((r) => r.json())
      .then((d) => setList(d.alerts ?? []))
      .catch(() => setList((x) => x ?? []));
  }, [vault]);
  useEffect(() => {
    load();
    const id = setInterval(load, 60_000);
    return () => clearInterval(id);
  }, [load]);

  const unit = KINDS.find((k) => k.id === kind)!.unit;
  const quote = quotes?.find((q) => q.symbol === symbol) ?? null;
  const spec = value.trim() ? cleanAlert({ symbol, kind, value: Number(value) }, SYMBOLS) : null;
  const already = spec && typeof spec !== "string" && quote ? alertHit(spec, { symbol, price: quote.price, vsDayAvg: quote.vsDayAvg }) : false;

  const add = async () => {
    if (!spec || typeof spec === "string") return;
    setBusy("add");
    setNote(null);
    try {
      const s = await sign("Set price alert", vault, describeAlert(spec));
      await post("/api/alerts", { vault, ...spec, ...s });
      setNote({ ok: true, msg: `Alert set: ${describeAlert(spec)}.` });
      setValue("");
      load();
    } catch (e) {
      setNote({ ok: false, msg: said(e) });
    } finally {
      setBusy(null);
    }
  };
  const remove = async (a: Alert) => {
    setBusy(a.id);
    setNote(null);
    try {
      const s = await sign("Remove price alert", vault, a.id);
      await post("/api/alerts", { vault, remove: a.id, ...s });
      load();
    } catch (e) {
      setNote({ ok: false, msg: said(e) });
    } finally {
      setBusy(null);
    }
  };

  const running = (list ?? []).filter((a) => a.active);
  const fired = (list ?? []).filter((a) => !a.active).slice(0, 3);
  if (!isOwner && !running.length) return null;

  return (
    <section id="alerts" className="sheet scroll-mt-28 p-6" aria-labelledby="alerts-title">
      <div className="flex items-baseline justify-between gap-3">
        <h2 id="alerts-title" className="display text-[22px]">
          Price alerts
        </h2>
        {list ? (
          <span className="data text-[12.5px] text-pencil">
            {running.length} of {MAX_ALERTS}
          </span>
        ) : null}
      </div>
      <p className="mt-1.5 text-[14px] text-pencil">Checked every 15 minutes. An alert tells you once, in the desk log and on the devices you switch on. It never trades.</p>

      {isOwner ? <PushSwitch vault={vault} /> : null}

      {isOwner ? (
        <form
          className="mt-4 grid gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            void add();
          }}
        >
          <div className="grid grid-cols-[minmax(0,2fr)_minmax(0,3fr)] gap-2">
            <label className="sr-only" htmlFor="alert-symbol">
              Stock
            </label>
            <select id="alert-symbol" className="field data min-h-[44px]" value={symbol} onChange={(e) => setSymbol(e.target.value)}>
              {SYMBOLS.map((x) => (
                <option key={x}>{x}</option>
              ))}
            </select>
            <label className="sr-only" htmlFor="alert-value">
              {unit === "$" ? "Price in dollars" : "Percent"}
            </label>
            <div className="relative">
              <span className="data pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-pencil" aria-hidden="true">
                {unit}
              </span>
              <input
                id="alert-value"
                className="field data min-h-[44px] !pl-8"
                inputMode="decimal"
                autoComplete="off"
                placeholder={unit === "$" ? (quote ? quote.price.toFixed(2) : "120") : "5"}
                value={value}
                onChange={(e) => setValue(e.target.value.replace(",", ".").replace(/[^0-9.]/g, "").slice(0, 10))}
              />
            </div>
          </div>
          <label className="sr-only" htmlFor="alert-kind">
            Tell me when it
          </label>
          <select id="alert-kind" className="field order-first min-h-[44px]" value={kind} onChange={(e) => setKind(e.target.value as AlertKind)}>
            {KINDS.map((k) => (
              <option key={k.id} value={k.id}>
                Tell me when it {k.label}
              </option>
            ))}
          </select>
          {typeof spec === "string" ? <p className="text-[13px] text-ink-r">{spec}</p> : already ? <p className="text-[13px] text-graphite/75">Already true now, so it fires at the next check.</p> : null}
          <button className="btn btn-ink mt-1 w-fit" disabled={busy !== null || !spec || typeof spec === "string"}>
            <Lbl>{busy === "add" ? "Check your wallet" : "Sign and set alert"}</Lbl>
          </button>
        </form>
      ) : null}
      {note ? (
        <p role="status" className={`mt-3 text-[13.5px] ${note.ok ? "text-ink-g" : "text-ink-r"}`}>
          {note.msg}
        </p>
      ) : null}

      {running.length || fired.length ? (
        <ul className="mt-4 divide-y divide-rule border-t border-rule">
          {running.map((a) => (
            <li key={a.id} className="flex items-center gap-3 py-2.5">
              <span className="min-w-0 flex-1 text-[14px] font-semibold">{describeAlert(a)}</span>
              {isOwner ? (
                <button type="button" className="practice-x" onClick={() => remove(a)} disabled={busy !== null} aria-label={`Remove alert: ${describeAlert(a)}`}>
                  <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true">
                    <path d="M4 4l8 8M12 4l-8 8" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
                  </svg>
                </button>
              ) : null}
            </li>
          ))}
          {fired.map((a) => (
            <li key={a.id} className="py-2.5 text-[13.5px] text-pencil">
              {describeAlert(a)}
              <span className="data mt-0.5 block text-[12px]">fired {a.fired_at ? day(a.fired_at) : ""}</span>
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  );
}

// ------------------------------------------------------------------ this device

type PushState = "none" | "home" | "blocked" | "off" | "on";
const PUSH_EVENT = "baryon-push";
const mark = (vault: string) => `baryon-push:${vault.toLowerCase()}`;

function pushState(vault: string): PushState {
  if (!PUSH_KEY) return "none";
  const ua = navigator.userAgent;
  const ios = /iPhone|iPad|iPod/.test(ua) || (ua.includes("Macintosh") && navigator.maxTouchPoints > 1);
  if (!("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window)) {
    // iPhone and iPad only offer notifications to a site on the Home Screen
    return ios && !window.matchMedia("(display-mode: standalone)").matches ? "home" : "none";
  }
  if (Notification.permission === "denied") return "blocked";
  return Notification.permission === "granted" && localStorage.getItem(mark(vault)) ? "on" : "off";
}
const watch = (l: () => void) => {
  window.addEventListener("storage", l);
  window.addEventListener(PUSH_EVENT, l);
  return () => {
    window.removeEventListener("storage", l);
    window.removeEventListener(PUSH_EVENT, l);
  };
};
const keyBytes = (k: string) => Uint8Array.from(atob(k.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));

function PushSwitch({ vault }: { vault: Address }) {
  const sign = useSigner();
  const state = useSyncExternalStore(watch, () => pushState(vault), () => "none" as PushState);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (state === "none") return null;
  if (state === "home") return <p className="mt-4 rounded-2xl bg-table px-4 py-3 text-[13.5px] text-graphite/75">To get these on this phone, tap Share, then Add to Home Screen, and open BARYON from there.</p>;
  if (state === "blocked") return <p className="mt-4 rounded-2xl bg-table px-4 py-3 text-[13.5px] text-graphite/75">Notifications are blocked for this site. Allow them in the browser&apos;s site settings, then reload.</p>;

  const flip = async () => {
    setBusy(true);
    setError(null);
    try {
      if (state === "on") {
        const endpoint = localStorage.getItem(mark(vault));
        await post("/api/push", { off: true, vault, endpoint });
        localStorage.removeItem(mark(vault));
      } else {
        if ((await Notification.requestPermission()) !== "granted") throw new Error("The browser did not allow notifications.");
        await navigator.serviceWorker.register("/sw.js");
        const reg = await navigator.serviceWorker.ready;
        const old = await reg.pushManager.getSubscription();
        const key = keyBytes(PUSH_KEY);
        const same = old?.options.applicationServerKey && new Uint8Array(old.options.applicationServerKey).join() === key.join();
        if (old && !same) await old.unsubscribe();
        const sub = old && same ? old : await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key });
        const { keys } = sub.toJSON();
        const s = await sign("Turn on notifications", vault, deviceDetail(sub.endpoint));
        await post("/api/push", { vault, endpoint: sub.endpoint, p256dh: keys?.p256dh, auth: keys?.auth, ...s });
        localStorage.setItem(mark(vault), sub.endpoint);
      }
    } catch (e) {
      setError(said(e));
    } finally {
      setBusy(false);
      window.dispatchEvent(new Event(PUSH_EVENT));
    }
  };

  return (
    <div className="mt-4 rounded-2xl bg-table px-4 py-3.5">
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[14px] font-semibold">Notify this device</p>
          <p className="mt-0.5 text-[13px] text-graphite/70">{state === "on" ? "Trades and price alerts arrive even with the page closed." : "Trades and price alerts, even with the page closed."}</p>
        </div>
        <button type="button" className={`btn ${state === "on" ? "btn-line" : "btn-ink"} !h-10 shrink-0 !px-4 text-[14px]`} onClick={flip} disabled={busy} aria-busy={busy}>
          <Lbl>{busy ? "Working" : state === "on" ? "Turn off" : "Turn on"}</Lbl>
        </button>
      </div>
      {error ? (
        <p role="alert" className="mt-2 text-[13px] text-ink-r">
          {error}
        </p>
      ) : null}
    </div>
  );
}
