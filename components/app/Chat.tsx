"use client";

import { useEffect, useRef, useState } from "react";

type Msg = { role: "user" | "assistant"; content: string };

const STARTERS = ["What did the Researcher say today?", "How much can the agents spend today?", "Write me a rule for buying dips in QQQ"];

export function Chat({ vault }: { vault?: string }) {
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = box.current;
    if (el && msgs.length) el.scrollTop = el.scrollHeight;
  }, [msgs]);

  const send = async (text: string) => {
    const t = text.trim();
    if (!t || busy) return;
    const next: Msg[] = [...msgs, { role: "user", content: t }];
    setMsgs([...next, { role: "assistant", content: "" }]);
    setInput("");
    setBusy(true);
    setError(null);
    try {
      const r = await fetch("/api/chat", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ vault, messages: next }) });
      if (!r.ok || !r.body) {
        const d = await r.json().catch(() => ({}));
        throw new Error(d.error || "The desk did not answer.");
      }
      const reader = r.body.getReader();
      const dec = new TextDecoder();
      let acc = "";
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        acc += dec.decode(value, { stream: true });
        setMsgs([...next, { role: "assistant", content: acc }]);
      }
    } catch (e) {
      setMsgs(next);
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="film on-dark relative flex min-h-[460px] flex-col overflow-hidden p-6">
      <span className="bloom -right-24 -top-24 h-64 w-64 bg-l-r opacity-20" aria-hidden="true" />
      <div className="relative flex items-center justify-between">
        <span className="display text-[22px] text-white">Ask the desk</span>
        <span className="flex gap-1.5" aria-hidden="true">
          <i className="dot q-r" />
          <i className="dot q-g" />
          <i className="dot q-b" />
        </span>
      </div>
      <div ref={box} className="relative mt-5 flex max-h-[460px] flex-1 flex-col gap-3 overflow-y-auto pr-1" aria-live="polite">
        {msgs.length === 0 ? (
          <div className="flex flex-col gap-2">
            {STARTERS.map((s) => (
              <button key={s} onClick={() => send(s)} className="rounded-2xl bg-white/[0.05] px-4 py-3 text-left text-[14.5px] text-[#d8dee2] shadow-[inset_0_0_0_1px_rgb(255_255_255/0.1)] transition-colors hover:bg-white/[0.1] hover:text-white">
                {s}
              </button>
            ))}
          </div>
        ) : (
          msgs.map((m, i) => (
            <div key={i} className={m.role === "user" ? "ml-8 self-end rounded-2xl rounded-br-md bg-white/[0.12] px-4 py-2.5 text-[15px] text-white" : "whitespace-pre-wrap text-[15px] leading-relaxed text-[#d8dee2]"}>
              {m.content || (busy && i === msgs.length - 1 ? <span className="label animate-pulse">thinking</span> : null)}
            </div>
          ))
        )}
      </div>
      {error ? <p className="mt-2 text-[13.5px] text-[#ff8aa5]">{error}</p> : null}
      <form
        className="relative mt-5 flex items-center gap-2 rounded-full bg-white/[0.06] p-1.5 pl-5 shadow-[inset_0_0_0_1px_rgb(255_255_255/0.12)] focus-within:shadow-[inset_0_0_0_1px_rgb(255_255_255/0.35)]"
        onSubmit={(e) => {
          e.preventDefault();
          send(input);
        }}
      >
        <label htmlFor="ask" className="sr-only">Message the desk</label>
        <input
          id="ask"
          className="min-h-[40px] min-w-0 flex-1 bg-transparent text-[15px] text-white outline-none placeholder:text-[#6f7a82]"
          placeholder="Ask about prices, the brief or your orders"
          value={input}
          maxLength={2000}
          onChange={(e) => setInput(e.target.value)}
        />
        <button className="grid size-10 shrink-0 place-items-center rounded-full bg-white text-void transition-transform hover:-translate-y-0.5 disabled:opacity-40" disabled={busy || !input.trim()} aria-label="Send">
          <svg viewBox="0 0 16 16" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M8 13V3M3.5 7.5 8 3l4.5 4.5" />
          </svg>
        </button>
      </form>
    </div>
  );
}
