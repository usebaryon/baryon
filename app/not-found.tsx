import type { Metadata } from "next";
import Link from "next/link";
import { Go, Lbl, Nudge } from "@/components/Btn";
import { Header } from "@/components/Chrome";
import { PageTransition } from "@/components/PageTransition";
import { Orbit } from "@/components/PageHero";

export const metadata: Metadata = { title: "Page not found" };

export default function NotFound() {
  return (
    <>
      <Header />
      <PageTransition>
        <main className="page on-dark relative flex flex-1 items-center overflow-hidden bg-void text-white">
          <span
            className="bloom -left-40 top-0 h-[30rem] w-[30rem] bg-l-r opacity-[0.2]"
            aria-hidden="true"
          />
          <span
            className="bloom -bottom-40 right-0 h-[30rem] w-[36rem] bg-l-b opacity-[0.24]"
            aria-hidden="true"
          />
          <div className="grain" aria-hidden="true" />
          <div className="relative mx-auto grid min-h-svh w-full max-w-[1320px] items-center gap-10 px-5 py-32 sm:px-8 lg:grid-cols-[minmax(0,1fr)_400px]">
            <div>
              <p className="hero-line eyebrow !text-mist">
                404 · no track here
              </p>
              <h1 className="display mt-5 max-w-3xl text-[clamp(44px,6.4vw,96px)]">
                <span className="hero-line" style={{ animationDelay: "100ms" }}>
                  Nothing passed
                </span>{" "}
                <span
                  className="hero-line text-white/45"
                  style={{ animationDelay: "220ms" }}
                >
                  through this page.
                </span>
              </h1>
              <p
                className="lede load-in mt-6 max-w-xl text-mist"
                style={{ animationDelay: "360ms" }}
              >
                The address may be mistyped, or the page moved. Your vault is
                where you left it.
              </p>
              <div
                className="load-in mt-9 flex flex-wrap gap-3"
                style={{ animationDelay: "480ms" }}
              >
                <Link href="/" className="btn btn-quark">
                  <Lbl>Back to the front page</Lbl>
                  <Go />
                </Link>
                <Link href="/app" className="btn btn-ghost">
                  <Lbl>Open your vault</Lbl>
                  <Nudge />
                </Link>
              </div>
            </div>
            <Orbit className="load-in hidden lg:block" />
          </div>
        </main>
      </PageTransition>
    </>
  );
}
