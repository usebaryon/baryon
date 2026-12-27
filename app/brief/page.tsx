import type { Metadata } from "next";
import { cacheLife } from "next/cache";
import Link from "next/link";
import { Go, Lbl } from "@/components/Btn";
import { BriefArticle } from "@/components/BriefArticle";
import { Footer, Header } from "@/components/Chrome";
import { PageTransition } from "@/components/PageTransition";
import { PageHero, Paper } from "@/components/PageHero";
import { listBriefs } from "@/lib/store";
import { stanceHistory } from "@/lib/stances";
import { StanceHistory } from "@/components/StanceHistory";

export const metadata: Metadata = {
  title: "Daily brief",
  description:
    "What the BARYON Researcher read this morning about the tokenized US stocks on Robinhood Chain, with a stance for each.",
  alternates: { canonical: "/brief" },
};

async function briefs() {
  "use cache";
  cacheLife("minutes");
  return listBriefs(14).catch(() => []);
}

export default async function BriefPage() {
  const [list, series] = await Promise.all([briefs(), stanceHistory().catch(() => [])]);
  const [today, ...older] = list;

  return (
    <>
      <Header />
      <PageTransition>
        <main className="page flex flex-1 flex-col bg-void">
          <PageHero
            eyebrow="The Researcher"
            q="r"
            title="Daily brief."
            muted="Before the open."
            lede="Written every weekday morning before the US open from the night's news. The Trader reads the stances when a rule asks for them."
          />
          <Paper>
            <div className="mx-auto w-full max-w-[1320px] px-5 pb-28 pt-16 sm:px-8 sm:pt-20">
              {today ? (
                <BriefArticle brief={today} />
              ) : (
                <div
                  className="sheet relative grid items-center gap-8 overflow-hidden rounded-[var(--radius-panel)] px-6 py-12 sm:px-12 sm:py-16 md:grid-cols-[1fr_auto]"
                  data-reveal
                >
                  <span
                    className="absolute inset-x-0 top-0 h-1 bg-[linear-gradient(90deg,var(--color-l-r),var(--color-l-g),var(--color-l-b))]"
                    aria-hidden="true"
                  />
                  <div className="max-w-2xl">
                    <h2 className="display text-[clamp(30px,3.6vw,48px)]">
                      No brief yet.
                    </h2>
                    <p className="lede mt-4 text-graphite/70">
                      The first one is written before the next US open. Prices
                      in the vault pools are live on the front page in the
                      meantime.
                    </p>
                  </div>
                  <Link href="/" className="btn btn-ink has-go w-fit">
                    <Lbl>See live prices</Lbl>
                    <Go />
                  </Link>
                </div>
              )}

              {series.length ? (
                <section className="mt-20" data-reveal>
                  <h2 className="display text-[clamp(26px,3vw,36px)]">Stances against the price</h2>
                  <div className="mt-3 flex flex-wrap items-end justify-between gap-4">
                    <p className="lede max-w-2xl text-graphite/70">Every stance the Researcher gave, on the pool price that followed it.</p>
                    <Link href="/brief/record" className="btn btn-ink has-go">
                      <Lbl>See the track record</Lbl>
                      <Go />
                    </Link>
                  </div>
                  <div className="mt-6">
                    <StanceHistory series={series} />
                  </div>
                </section>
              ) : null}

              {older.length ? (
                <section className="mt-20" data-reveal>
                  <h2 className="display text-[clamp(26px,3vw,36px)]">
                    Earlier briefs
                  </h2>
                  <ul className="mt-6 divide-y divide-rule border-y border-rule">
                    {older.map((b) => (
                      <li key={b.id}>
                        <Link href={`/brief/${b.id}`} className="grid gap-1 py-5 transition-colors hover:bg-sheet/60 sm:grid-cols-[160px_1fr] sm:px-3">
                          <span className="data text-[13px] text-pencil">{b.id}</span>
                          <span className="text-[17px]">{b.headline}</span>
                        </Link>
                      </li>
                    ))}
                  </ul>
                </section>
              ) : null}
            </div>
            <Footer />
          </Paper>
        </main>
      </PageTransition>
    </>
  );
}
