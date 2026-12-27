"use client";

import { useState } from "react";
import { HOLD_BAND, type Horizon, type TrackRecord as Rec } from "@/lib/record";

const STANCE_Q: Record<string, string> = { accumulate: "q-g", trim: "q-r", hold: "q-b" };
const RULE: Record<string, (h: Horizon) => string> = {
  accumulate: () => "right when the price rose",
  trim: () => "right when the price fell",
  hold: (h) => `right when it moved less than ${HOLD_BAND[h] * 100}%`,
};
const pct = (x: number | null, digits = 0) => (x === null ? "–" : `${(x * 100).toFixed(digits)}%`);
const signed = (x: number) => `${x > 0 ? "+" : x < 0 ? "−" : ""}${Math.abs(x * 100).toFixed(1)}%`;
const money = (n: number) => `$${n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const when = (t: number) => new Date(t).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });

/** The Researcher's calls graded against the pool price, over a day or a week. */
export function TrackRecord({ day, week }: { day: Rec; week: Rec }) {
  const [h, setH] = useState<Horizon>(day.overall.scored || !week.overall.scored ? "day" : "week");
  const r = h === "day" ? day : week;
  const o = r.overall;
  const span = h === "day" ? "24 hours" : "a week";

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex gap-1.5" role="group" aria-label="Graded after">
          {(["day", "week"] as Horizon[]).map((x) => (
            <button key={x} className="pick" aria-pressed={x === h} onClick={() => setH(x)}>
              <span className="font-semibold">{x === "day" ? "After 24 hours" : "After a week"}</span>
              <span className="opacity-60">{(x === "day" ? day : week).overall.scored}</span>
            </button>
          ))}
        </div>
        <p className="text-[13px] text-pencil">Pool prices from Robinhood Chain. Watch calls name no direction and are not graded.</p>
      </div>

      {o.scored === 0 ? (
        <div className="sheet p-8 text-center sm:p-12">
          <p className="display text-[26px]">Nothing to grade yet.</p>
          <p className="mx-auto mt-3 max-w-md text-[15px] text-graphite/70">
            A call is graded once the pool has a price {span} after the brief that made it. {o.calls ? `${o.calls} call${o.calls > 1 ? "s are" : " is"} waiting.` : "The first brief starts the record."}
          </p>
        </div>
      ) : (
        <>
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
            <div className="sheet record-hero relative overflow-hidden p-7 sm:p-9">
              <span className="absolute inset-x-0 top-0 h-1 bg-[linear-gradient(90deg,var(--color-l-r),var(--color-l-g),var(--color-l-b))]" aria-hidden="true" />
              <p className="label">Calls right after {span}</p>
              <p className="display mt-3 text-[clamp(64px,9vw,112px)] leading-[0.9] tabular-nums">{pct(o.rate)}</p>
              <p className="mt-4 text-[15px] text-graphite/75">
                {o.right} of {o.scored} graded calls.{o.avgMove !== null ? ` Average move after a call: ${signed(o.avgMove)}.` : ""}
              </p>
              {r.upShare !== null ? (
                <p className="mt-5 border-t border-rule pt-4 text-[13.5px] text-graphite/65">
                  For scale: the price simply rose in {pct(r.upShare)} of the same {span} windows, so calling accumulate every time would have scored that.
                </p>
              ) : null}
            </div>
            <ul className="grid gap-3 sm:grid-cols-3">
              {r.byStance.map(({ stance, tally: t }) => (
                <li key={stance} className={`sheet ${STANCE_Q[stance]} flex flex-col p-5 sm:p-6`}>
                  <p className="flex items-center gap-2 text-[15px] font-semibold capitalize">
                    <i className="dot !h-1.5 !w-1.5" />
                    {stance}
                  </p>
                  <p className="mt-1 text-[12.5px] text-pencil">{RULE[stance](h)}</p>
                  <p className="display mt-auto pt-6 text-[44px] leading-none tabular-nums">{pct(t.rate)}</p>
                  <div className="record-bar mt-3" aria-hidden="true">
                    <i style={{ width: `${(t.rate ?? 0) * 100}%` }} />
                  </div>
                  <p className="data mt-2.5 text-[12px] text-pencil">
                    {t.right}/{t.scored} graded{t.calls > t.scored ? ` · ${t.calls - t.scored} waiting` : ""}
                    {t.avgMove !== null ? ` · avg ${signed(t.avgMove)}` : ""}
                  </p>
                </li>
              ))}
            </ul>
          </div>

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:items-start">
            <div className="sheet p-6 sm:p-7">
              <h3 className="text-[17px] font-semibold">By stock</h3>
              <table className="mt-4 w-full text-[14px]">
                <thead>
                  <tr className="label text-left">
                    <th className="pb-2 font-medium">Stock</th>
                    <th className="pb-2 text-right font-medium">Right</th>
                    <th className="pb-2 text-right font-medium">Rate</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-rule">
                  {r.bySymbol.map(({ symbol, tally: t }) => (
                    <tr key={symbol}>
                      <td className="data py-2.5 font-semibold">{symbol}</td>
                      <td className="data py-2.5 text-right text-graphite/70">
                        {t.right}/{t.scored}
                      </td>
                      <td className="py-2.5 text-right">
                        <span className="record-rate" style={{ ["--r" as string]: t.rate ?? 0 }}>
                          {pct(t.rate)}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="sheet p-4 sm:p-7">
              <h3 className="px-1 text-[17px] font-semibold sm:px-0">Latest graded calls</h3>
              <ul className="mt-4 flex flex-col gap-2">
                {r.latest.slice(0, 12).map((c) => {
                  const later = h === "day" ? c.next : c.week;
                  return (
                    <li key={`${c.symbol}-${c.at}`} className={`record-call ${STANCE_Q[c.stance]}`}>
                      <span className="data hidden w-14 shrink-0 text-[12px] text-pencil sm:block">{when(c.at)}</span>
                      <span className="data w-12 shrink-0 font-semibold">{c.symbol}</span>
                      <span className="record-chip">{c.stance}</span>
                      <span className="data hidden min-w-0 flex-1 truncate text-[12.5px] text-graphite/60 sm:block">
                        {money(c.price!)} → {money(later!)}
                      </span>
                      <span className={`data ml-auto shrink-0 text-[13px] ${c.move >= 0 ? "text-ink-g" : "text-ink-r"}`}>{signed(c.move)}</span>
                      <span className={`record-verdict ${c.right ? "is-right" : "is-wrong"}`}>{c.right ? "Right" : "Wrong"}</span>
                    </li>
                  );
                })}
              </ul>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
