import type { Metadata } from "next";
import Link from "next/link";
import { Lbl } from "@/components/Btn";
import { Mark } from "@/components/Mark";

export const metadata: Metadata = { title: "Offline", robots: { index: false } };

/** Shown by the service worker when a page is opened with no network and no stored copy of it. */
export default function OfflinePage() {
  return (
    <main className="on-dark relative flex flex-1 flex-col items-center justify-center bg-void px-6 py-24 text-center text-white">
      <div className="grain" aria-hidden="true" />
      <Mark size={44} core="#e9edf2" />
      <h1 className="display mt-8 text-[clamp(36px,6vw,64px)]">
        No network. <span className="text-white/45">The vault is fine.</span>
      </h1>
      <p className="lede mt-5 max-w-[30rem] text-mist">Your vault lives on Robinhood Chain, not on this phone. The agents keep to your limits whether this page is open or not. Reconnect to see the latest.</p>
      <Link href="/app" className="btn btn-light mt-9">
        <Lbl>Try again</Lbl>
      </Link>
    </main>
  );
}
