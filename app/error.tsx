"use client";

import Link from "next/link";
import { Lbl, Nudge } from "@/components/Btn";

export default function Error({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <main className="page on-dark relative flex flex-1 items-center overflow-hidden bg-void text-white">
      <span className="bloom -left-40 top-0 h-[30rem] w-[30rem] bg-l-r opacity-[0.14]" aria-hidden="true" />
      <div className="grain" aria-hidden="true" />
      <div className="relative mx-auto w-full max-w-[1320px] px-5 py-32 sm:px-8">
        <p className="eyebrow !text-mist">Something broke</p>
        <h1 className="display mt-5 max-w-3xl text-[clamp(40px,5.6vw,80px)]">
          This page failed to load. <span className="text-white/45">Your vault did not.</span>
        </h1>
        <p className="lede mt-6 max-w-xl text-mist">
          Nothing in your vault changed: pages only read from the chain. Try again, and if it keeps failing, the chain&apos;s RPC may be slow.
        </p>
        <div className="mt-9 flex flex-wrap gap-3">
          <button className="btn btn-light" onClick={reset}>
            <Lbl>Try again</Lbl>
          </button>
          <Link href="/" className="btn btn-ghost">
            <Lbl>Front page</Lbl>
            <Nudge />
          </Link>
        </div>
      </div>
    </main>
  );
}
