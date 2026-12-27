import type { Metadata } from "next";
import { Footer, Header } from "@/components/Chrome";
import { PageTransition } from "@/components/PageTransition";
import { Desk } from "@/components/app/Desk";
import { Providers } from "@/components/app/Providers";

export const metadata: Metadata = {
  title: "Your vault",
  description:
    "Open a BARYON vault on Robinhood Chain, fund it, write orders for the agents and follow every trade.",
  alternates: { canonical: "/app" },
};

export default function AppPage() {
  return (
    <>
      <Header />
      <PageTransition>
        <main className="page flex flex-1 flex-col bg-void">
          <Providers>
            <Desk footer={<Footer />} />
          </Providers>
        </main>
      </PageTransition>
    </>
  );
}
