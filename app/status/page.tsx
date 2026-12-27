import type { Metadata } from "next";
import { connection } from "next/server";
import { Footer, Header } from "@/components/Chrome";
import { PageHero, Paper } from "@/components/PageHero";
import { PageTransition } from "@/components/PageTransition";
import { explorer } from "@/lib/chain";
import { deskStatus, type Health } from "@/lib/status";
import { pct, type UptimeDay } from "@/lib/uptime";

export const instant = false;

export const metadata: Metadata = {
  title: "Desk status",
  description: "Whether the BARYON desk is running: its last runs, the executor's gas, the price pools and Robinhood Chain, read live.",
  alternates: { canonical: "/status" },
};

const WORD: Record<Health, string> = { ok: "Running.", late: "Running late.", down: "Needs a look.", idle: "Not started yet." };
const PILL: Record<Health, string> = { ok: "Working", late: "Late", down: "Problem", idle: "Not started" };
const Q: Record<Health, string> = { ok: "q-g", late: "q-amber", down: "q-r", idle: "q-idle" };
const hhmm = (t: number) => new Date(t).toISOString().slice(11, 16);
const stamp = (t: number) => new Date(t).toLocaleString("en-US", { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit", hour12: false, timeZone: "UTC" });
const inMin = (t: number, now: number) => {
  const m = Math.max(1, Math.round((t - now) / 60_000));
  return m < 90 ? `in ${m} min` : `in ${Math.round(m / 60)} h`;
};

const dayLabel = (day: string) => new Date(`${day}T00:00:00Z`).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
const dayTone = (d: UptimeDay) => (d.share === null ? "is-none" : d.share >= 0.99 ? "is-ok" : d.share >= 0.9 ? "is-some" : "is-err");
const dayText = (d: UptimeDay) =>
  `${dayLabel(d.day)}: ${d.share === null ? "no runs due" : `${pct(d.share)}, ${d.ok} of ${d.expected} runs clean${d.filled ? `, ${d.filled} filled` : ""}`}`;

export default async function StatusPage() {
  await connection();
  const s = await deskStatus();
  const now = s.checkedAt;
  const strip = [...s.desk].reverse();
  const okRuns = s.desk.filter((r) => r.ok).length;

  return (
    <>
      <Header />
      <PageTransition>
        <main className="page flex flex-1 flex-col bg-void">
          <PageHero eyebrow="The desk" q="g" title="Status." muted={WORD[s.overall]} lede="Read live each time this page loads: the desk's own run log, the executor's wallet, the price pools and Robinhood Chain." />
          <Paper>
            <div className="mx-auto flex w-full max-w-[1320px] flex-col gap-6 px-5 pb-28 pt-16 sm:px-8 sm:pt-20">
              <section className={`status-hero ${Q[s.overall]}`} aria-label="Overall">
                <span className="status-beacon" aria-hidden="true" />
                <div className="min-w-0">
                  <p className="text-[clamp(22px,2.4vw,30px)] font-semibold">{s.overall === "ok" ? "Everything is working." : s.overall === "idle" ? "The desk has not started yet." : s.overall === "late" ? "Working, with something late." : "Something needs a look."}</p>
                  <p className="data mt-1.5 text-[12.5px] text-pencil">Checked {hhmm(now)} UTC · reload for a fresh read</p>
                </div>
                <dl className="status-next">
                  <div>
                    <dt className="label">Next desk run</dt>
                    <dd className="data mt-1 text-[15px]">
                      {hhmm(s.nextDesk)} UTC <span className="text-pencil">{inMin(s.nextDesk, now)}</span>
                    </dd>
                  </div>
                  <div>
                    <dt className="label">Next brief</dt>
                    <dd className="data mt-1 text-[15px]">
                      {stamp(s.nextResearch)} <span className="text-pencil">UTC</span>
                    </dd>
                  </div>
                </dl>
              </section>

              <ul className="sheet divide-y divide-rule overflow-hidden !p-0" aria-label="Parts of the desk">
                {s.parts.map((p) => (
                  <li key={p.name} className="grid gap-2 px-5 py-4 sm:grid-cols-[200px_minmax(0,1fr)_auto] sm:items-center sm:gap-6 sm:px-7">
                    <span className="text-[15px] font-semibold">{p.name}</span>
                    <span className="min-w-0 text-[14.5px] text-graphite/75">
                      {p.line}
                      {p.detail ? <span className="data mt-1 block break-words text-[12px] text-pencil">{p.detail}</span> : null}
                    </span>
                    <span className={`status-pill ${Q[p.health]}`}>
                      <i aria-hidden="true" />
                      {PILL[p.health]}
                    </span>
                  </li>
                ))}
              </ul>

              <section className="sheet p-6 sm:p-8" aria-labelledby="uptime">
                <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-2">
                  <div>
                    <h2 id="uptime" className="text-[18px] font-semibold">
                      Last 30 days
                    </h2>
                    <p className="mt-1 max-w-xl text-[14px] text-graphite/70">
                      {s.uptime.share === null
                        ? "One bar a day, drawn from the first desk run on."
                        : `${s.uptime.ok.toLocaleString("en-US")} of ${s.uptime.expected.toLocaleString("en-US")} runs were clean. A run that never came counts as missed.`}
                    </p>
                  </div>
                  <p className="display text-[clamp(30px,3.4vw,44px)] leading-none tabular-nums">{s.uptime.share === null ? "–" : pct(s.uptime.share)}</p>
                </div>
                <ol className="status-strip is-days mt-6" aria-label="Clean desk runs per day, oldest first">
                  {s.uptime.days.map((d) => (
                    <li key={d.day} className={dayTone(d)} title={dayText(d)}>
                      <span className="sr-only">{dayText(d)}</span>
                    </li>
                  ))}
                </ol>
                <div className="data mt-2 flex justify-between text-[12px] text-pencil" aria-hidden="true">
                  <span>{dayLabel(s.uptime.days[0].day)}</span>
                  <span>Today</span>
                </div>
                <div className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-[12px] text-pencil">
                  <span className="status-key is-day">99% or more clean</span>
                  <span className="status-key is-some">90 to 99%</span>
                  <span className="status-key is-err">Under 90%</span>
                  <span className="status-key is-none">Before the first run</span>
                </div>
              </section>

              <section className="sheet p-6 sm:p-8" aria-labelledby="runs">
                <div className="flex flex-wrap items-baseline justify-between gap-3">
                  <h2 id="runs" className="text-[18px] font-semibold">
                    Desk runs
                  </h2>
                  <p className="data text-[12.5px] text-pencil">{s.desk.length ? `${okRuns} of the last ${s.desk.length} ran cleanly` : "none recorded yet"}</p>
                </div>
                {strip.length ? (
                  <>
                    <ol className="status-strip mt-5" aria-label="Last runs, oldest first">
                      {strip.map((r) => (
                        <li
                          key={r.id}
                          className={r.ok ? (Number(r.report.filled ?? 0) > 0 ? "is-fill" : "is-ok") : "is-err"}
                          title={`${stamp(Date.parse(r.at))} UTC · ${r.ok ? `${r.report.checked ?? 0} checked, ${r.report.filled ?? 0} filled, ${r.report.skipped ?? 0} skipped` : "failed"} · ${(r.ms / 1000).toFixed(1)}s`}
                        />
                      ))}
                    </ol>
                    <div className="mt-2.5 flex flex-wrap gap-x-5 gap-y-1 text-[12px] text-pencil">
                      <span className="status-key is-ok">Ran, nothing due</span>
                      <span className="status-key is-fill">Ran and traded</span>
                      <span className="status-key is-err">Failed</span>
                    </div>
                    <div className="mt-6 overflow-x-auto">
                      <table className="w-full min-w-[560px] text-[13.5px]">
                        <thead>
                          <tr className="label text-left">
                            <th className="pb-2 font-medium">Time (UTC)</th>
                            <th className="pb-2 text-right font-medium">Checked</th>
                            <th className="pb-2 text-right font-medium">Filled</th>
                            <th className="pb-2 text-right font-medium">Skipped</th>
                            <th className="pb-2 text-right font-medium">Errors</th>
                            <th className="pb-2 text-right font-medium">Alerts sent</th>
                            <th className="pb-2 text-right font-medium">Took</th>
                          </tr>
                        </thead>
                        <tbody className="data divide-y divide-rule">
                          {s.desk.slice(0, 8).map((r) => (
                            <tr key={r.id} className={r.ok ? "" : "text-ink-r"}>
                              <td className="py-2.5">{stamp(Date.parse(r.at))}</td>
                              <td className="py-2.5 text-right">{r.report.checked ?? "–"}</td>
                              <td className="py-2.5 text-right">{r.report.filled ?? "–"}</td>
                              <td className="py-2.5 text-right">{r.report.skipped ?? "–"}</td>
                              <td className="py-2.5 text-right">{r.ok ? (r.report.errors ?? 0) : "failed"}</td>
                              <td className="py-2.5 text-right">{r.report.alerts ?? 0}</td>
                              <td className="py-2.5 text-right text-pencil">{(r.ms / 1000).toFixed(1)}s</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </>
                ) : (
                  <p className="mt-3 text-[14.5px] text-graphite/70">The run log fills in as soon as the desk cron starts. Every run is recorded here, clean or not.</p>
                )}
              </section>

              {s.executor ? (
                <p className="text-[13.5px] text-pencil">
                  The executor is the one address the agents trade from. It can swap inside a vault&apos;s limits and can never withdraw.{" "}
                  <a className="link data" href={explorer(`address/${s.executor.address}`)} target="_blank" rel="noreferrer">
                    {s.executor.address.slice(0, 6)}…{s.executor.address.slice(-4)}
                  </a>
                </p>
              ) : null}
            </div>
            <Footer />
          </Paper>
        </main>
      </PageTransition>
    </>
  );
}
