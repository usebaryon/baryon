import type { Metadata } from "next";
import Link from "next/link";
import { Footer, Header } from "@/components/Chrome";
import { PageTransition } from "@/components/PageTransition";
import { PageHero, Paper } from "@/components/PageHero";
import { TrackRecord } from "@/components/TrackRecord";
import { HOLD_BAND, trackRecord, type CallMark } from "@/lib/record";
import { stanceHistory } from "@/lib/stances";

export const metadata: Metadata = {
  title: "Researcher track record",
  description: "Every stance the BARYON Researcher gave, graded against what the pool price on Robinhood Chain did next: after 24 hours and after a week.",
  alternates: { canonical: "/brief/record" },
};

export default async function RecordPage() {
  const series = await stanceHistory().catch(() => []);
  const marks: CallMark[] = series.flatMap((s) => s.marks.map((m) => ({ symbol: s.symbol, day: m.day, at: m.at, stance: m.stance, price: m.price, next: m.next, week: m.week })));
  const day = trackRecord(marks, "day");
  const week = trackRecord(marks, "week");

  return (
    <>
      <Header />
      <PageTransition>
        <main className="page flex flex-1 flex-col bg-void">
          <PageHero
            eyebrow="The Researcher"
            q="r"
            title="Track record."
            muted="Graded by the pool."
            lede="Every stance from the daily brief, set against what the stock's own pool price did next. Nothing is picked out: every call that can be graded is."
          />
          <Paper>
            <div className="mx-auto flex w-full max-w-[1320px] flex-col gap-16 px-5 pb-28 pt-16 sm:px-8 sm:pt-20">
              <section aria-label="Track record" data-reveal>
                <TrackRecord day={day} week={week} />
              </section>
              <section aria-labelledby="rules" className="grid gap-8 lg:grid-cols-12" data-reveal>
                <h2 id="rules" className="display text-[clamp(26px,3vw,36px)] lg:col-span-4">
                  How a call is graded.
                </h2>
                <dl className="divide-y divide-rule border-y border-rule lg:col-span-8">
                  {[
                    ["The price", "The stock's Uniswap v3 pool on Robinhood Chain, the same pools the vaults trade in. Hourly points, read from the pool's own price record."],
                    ["The moment", "The hour the brief was written, then 24 hours and a week later. A call is graded once the later price exists."],
                    ["Accumulate", "Right when the price was higher afterwards."],
                    ["Trim", "Right when the price was lower afterwards."],
                    ["Hold", `Right when the price moved less than ${HOLD_BAND.day * 100}% in a day, or less than ${HOLD_BAND.week * 100}% in a week.`],
                    ["Watch", "Names no direction, so it is shown on the brief but not graded."],
                  ].map(([k, v]) => (
                    <div key={k} className="grid gap-2 py-4 sm:grid-cols-[minmax(0,1fr)_minmax(0,3fr)] sm:gap-8">
                      <dt className="text-[15px] font-semibold">{k}</dt>
                      <dd className="text-[15px] text-graphite/75">{v}</dd>
                    </div>
                  ))}
                </dl>
              </section>
              <p className="text-[14px] text-pencil">
                <Link className="link" href="/brief">
                  Read today&apos;s brief
                </Link>
              </p>
            </div>
            <Footer />
          </Paper>
        </main>
      </PageTransition>
    </>
  );
}
