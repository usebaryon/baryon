"use client";

import { useState } from "react";
import { Go, Lbl } from "@/components/Btn";
import { useReown } from "./Providers";

/** One button that opens the Reown modal: browser wallets, mobile wallets by QR, and the full wallet list. */
export function ReownConnect() {
  const { restoring, prepare, open } = useReown();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  return (
    <>
      <button
        className="btn btn-quark gap-2"
        // the download starts as the pointer reaches the button, so the modal is usually ready by the click
        onPointerEnter={prepare}
        onFocus={prepare}
        onClick={async () => {
          setBusy(true);
          setFailed(false);
          await open().catch(() => setFailed(true));
          setBusy(false);
        }}
        disabled={busy || restoring}
        aria-haspopup="dialog"
        aria-busy={busy || restoring}
      >
        <Lbl>{restoring ? "Reconnecting" : busy ? "Opening" : "Connect wallet"}</Lbl>
        <Go />
      </button>
      <p role="status" className={`basis-full text-[13.5px] ${failed ? "text-l-r" : "text-mist"}`}>
        {failed ? "The wallet list did not load. Check your connection and try again." : "Browser wallets, or scan the QR with a wallet on your phone."}
      </p>
    </>
  );
}
