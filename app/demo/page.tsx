import type { Metadata } from "next";
import { Footer, Header } from "@/components/Chrome";
import { PageHero, Paper } from "@/components/PageHero";
import { PageTransition } from "@/components/PageTransition";
import { DemoDesk } from "@/components/demo/DemoDesk";

export const metadata: Metadata = {
  title: "Practice vault",
  description: "Try the BARYON desk with pretend USDG: write orders, and the agents check them at live Robinhood Chain pool prices. No wallet, no transaction.",
  alternates: { canonical: "/demo" },
};

export default function DemoPage() {
  return (
    <>
      <Header />
      <PageTransition>
        <main className="page flex flex-1 flex-col bg-void">
          <PageHero eyebrow="Practice" q="b" title="Practice vault." muted="Pretend money, real prices." lede="The same Trader and Saver, the same limits and fee, at live pool prices. Nothing is signed and nothing goes on chain." />
          <Paper>
            <div className="mx-auto w-full max-w-[1320px] px-5 pb-28 pt-16 sm:px-8 sm:pt-20">
              <DemoDesk />
            </div>
            <Footer />
          </Paper>
        </main>
      </PageTransition>
    </>
  );
}
