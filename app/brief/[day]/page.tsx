import type { Metadata } from "next";
import { cacheLife } from "next/cache";
import Link from "next/link";
import { notFound } from "next/navigation";
import { BriefArticle } from "@/components/BriefArticle";
import { Go, Lbl } from "@/components/Btn";
import { Footer, Header } from "@/components/Chrome";
import { CopyText } from "@/components/CopyText";
import { PageHero, Paper } from "@/components/PageHero";
import { PageTransition } from "@/components/PageTransition";
import { briefByDay } from "@/lib/store";

// waits for the brief, so a day without one is a real 404
export const instant = false;

const SITE = process.env.NEXT_PUBLIC_SITE_URL || "https://usebaryon.com";
const long = (day: string) => new Date(`${day}T00:00:00Z`).toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric", year: "numeric", timeZone: "UTC" });

async function read(day: string) {
  "use cache";
  cacheLife("minutes");
  return /^\d{4}-\d{2}-\d{2}$/.test(day) ? briefByDay(day) : null;
}

export async function generateMetadata({ params }: { params: Promise<{ day: string }> }): Promise<Metadata> {
  const { day } = await params;
  const r = await read(day).catch(() => null);
  if (!r) return { title: "No brief for that day", robots: { index: false } };
  return {
    title: `${r.brief.headline} · Brief for ${day}`,
    description: r.brief.summary.slice(0, 200),
    alternates: { canonical: `/brief/${day}` },
    openGraph: { type: "article", publishedTime: r.brief.created_at, title: r.brief.headline, description: r.brief.summary.slice(0, 200) },
  };
}

export default async function BriefDayPage({ params }: { params: Promise<{ day: string }> }) {
  const { day } = await params;
  const r = await read(day);
  if (!r) notFound();
  const url = `${SITE}/brief/${day}`;
  return (
    <>
      <Header />
      <PageTransition>
        <main className="page flex flex-1 flex-col bg-void">
          <PageHero eyebrow="The Researcher" q="r" compact title="Brief for" muted={long(day)} lede="What the Researcher wrote that morning, before the US open. Kept as it was written." />
          <Paper>
            <div className="mx-auto w-full max-w-[1320px] px-5 pb-28 pt-16 sm:px-8 sm:pt-20">
              <BriefArticle brief={r.brief} />
              <div className="mt-6 flex flex-wrap items-center gap-x-5 gap-y-3 text-[14px]">
                <CopyText text={url} label="Copy the link" />
                <a className="link" href={`https://x.com/intent/post?${new URLSearchParams({ text: r.brief.headline, url })}`} target="_blank" rel="noreferrer">
                  Post on X
                </a>
              </div>
              <nav aria-label="Other briefs" className="mt-14 grid gap-3 border-t border-rule pt-8 sm:grid-cols-[1fr_auto_1fr] sm:items-center">
                <span>
                  {r.prev ? (
                    <Link className="link data text-[14px]" href={`/brief/${r.prev}`}>
                      Earlier: {r.prev}
                    </Link>
                  ) : null}
                </span>
                <Link href="/brief" className="btn btn-ink has-go w-fit">
                  <Lbl>All briefs</Lbl>
                  <Go />
                </Link>
                <span className="sm:text-right">
                  {r.next ? (
                    <Link className="link data text-[14px]" href={`/brief/${r.next}`}>
                      Later: {r.next}
                    </Link>
                  ) : null}
                </span>
              </nav>
            </div>
            <Footer />
          </Paper>
        </main>
      </PageTransition>
    </>
  );
}
