"use client";

import qrcode from "qrcode-generator";
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { useConnect, useConnection, useConnectors, type Connector } from "wagmi";
import { Go, Lbl } from "@/components/Btn";
import { CopyText } from "@/components/CopyText";
import { Mark } from "@/components/Mark";
import { connectProblem, trustLink } from "@/lib/wallet-links";
import { abandonPairing, PHONE_ID } from "./phone-wallet";

const never = () => () => {};
const useOnPhone = () =>
  useSyncExternalStore(
    never,
    () => /android|iphone|ipad|ipod/i.test(navigator.userAgent),
    () => false,
  );

/** The pairing link as a QR code, always dark on white so every camera reads it, with the mark in the middle. */
function Qr({ value }: { value: string }) {
  const { n, d } = useMemo(() => {
    const q = qrcode(0, "M");
    q.addData(value);
    q.make();
    const n = q.getModuleCount();
    // the middle stays free for the mark; level M repairs far more than this small square hides
    const hole = Math.floor(n * 0.09);
    const mid = (n - 1) / 2;
    let d = "";
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (q.isDark(y, x) && !(Math.abs(x - mid) <= hole && Math.abs(y - mid) <= hole)) d += `M${x} ${y}h1v1h-1z`;
    return { n, d };
  }, [value]);
  return (
    <div className="relative mx-auto w-full max-w-[328px] rounded-[22px] bg-white p-5">
      <svg viewBox={`0 0 ${n} ${n}`} className="block w-full" shapeRendering="crispEdges" role="img" aria-label="QR code that pairs MetaMask on your phone">
        <path d={d} fill="#07090c" />
      </svg>
      <span className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2" aria-hidden="true">
        <Mark size={34} core="#07090c" />
      </span>
    </div>
  );
}

const Phone = () => (
  <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <rect x="6.5" y="2.5" width="11" height="19" rx="2.6" />
    <path d="M10.5 18.5h3" />
  </svg>
);
const Browser = () => (
  <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <rect x="3" y="4.5" width="18" height="15" rx="2.6" />
    <path d="M3 9.2h18M6 6.9h.1" />
  </svg>
);

const ROW = "wallet-row flex w-full items-center gap-4 rounded-2xl px-4 py-3 text-left";
function RowBody({ icon, name, about, end }: { icon: ReactNode; name: string; about?: string; end?: ReactNode }) {
  return (
    <>
      <span className="grid size-11 shrink-0 place-items-center overflow-hidden rounded-[13px] bg-white/[0.08]">{icon}</span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[16px] font-semibold">{name}</span>
        {about ? <span className="block text-[13.5px] leading-snug text-mist">{about}</span> : null}
      </span>
      {end}
    </>
  );
}

/**
 * One button and BARYON's own wallet window. Wallets in this browser connect directly; MetaMask on a phone
 * pairs by QR; on a phone the page can reopen inside a wallet's browser. Nothing here needs an outside account.
 */
export function ConnectWallet() {
  const connectors = useConnectors();
  const connect = useConnect();
  const { isReconnecting } = useConnection();
  const onPhone = useOnPhone();
  const dialog = useRef<HTMLDialogElement>(null);
  const [picked, setPicked] = useState<string | null>(null);
  const [uri, setUri] = useState<string | null>(null);
  const [old, setOld] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [here, setHere] = useState("");
  // Whatever is started last counts: the answer to a request that was left behind is ignored.
  const turn = useRef(0);

  // When wallets announce themselves, the generic "injected" entry is a duplicate. Without any it only
  // helps where a wallet sits in the page unannounced.
  const announced = connectors.filter((c) => c.type === "injected" && c.id !== "injected");
  const [hasInjected, setHasInjected] = useState(false);
  const inBrowser = announced.length ? announced : hasInjected ? connectors.filter((c) => c.id === "injected") : [];
  const phone = connectors.find((c) => c.id === PHONE_ID);
  const pairing = picked === PHONE_ID && !onPhone;

  const show = () => {
    setHere(window.location.href.split("#")[0]);
    setHasInjected("ethereum" in window);
    setProblem(null);
    dialog.current?.showModal();
  };
  // Pairing keeps waiting for the phone until it is told to stop, and refuses a second try meanwhile.
  const waiting = useRef(false);
  const stop = useCallback(async () => {
    turn.current++;
    if (!waiting.current) return;
    waiting.current = false;
    await abandonPairing(phone);
  }, [phone]);

  const back = useCallback(() => {
    void stop();
    setPicked(null);
    setUri(null);
    setProblem(null);
  }, [stop]);

  const pick = async (c: Connector) => {
    setPicked(c.id);
    setUri(null);
    setOld(false);
    setProblem(null);
    await stop();
    const mine = ++turn.current;
    waiting.current = c.id === PHONE_ID;
    const e = await connect.mutateAsync({ connector: c }).then(
      () => null,
      (e: unknown) => e,
    );
    if (mine !== turn.current) return;
    waiting.current = false;
    setPicked(null);
    setUri(null);
    setProblem(connectProblem(e));
  };

  useEffect(() => {
    if (!phone) return;
    const onMessage = (m: { type: string; data?: unknown }) => {
      if (m.type === "display_uri" && typeof m.data === "string") setUri(m.data);
    };
    phone.emitter.on("message", onMessage);
    return () => phone.emitter.off("message", onMessage);
  }, [phone]);

  // MetaMask accepts a code for a minute. An old one is covered, not replaced: someone may be approving it right now.
  useEffect(() => {
    if (!uri) return;
    const t = window.setTimeout(() => setOld(true), 58_000);
    return () => window.clearTimeout(t);
  }, [uri]);

  return (
    <>
      <button type="button" className="btn btn-quark" onClick={show} disabled={isReconnecting} aria-haspopup="dialog">
        <Lbl>{isReconnecting ? "Reconnecting" : "Connect wallet"}</Lbl>
        <Go />
      </button>

      <dialog
        ref={dialog}
        aria-labelledby="wallet-title"
        onClose={back}
        onClick={(e) => {
          if (e.target === e.currentTarget) dialog.current?.close();
        }}
        className="wallet-dialog on-dark"
      >
        <div className="relative overflow-hidden px-5 pb-6 pt-5 sm:px-7 sm:pb-7 sm:pt-6">
          <span className="bloom -left-24 -top-28 h-56 w-56 bg-l-r opacity-25" aria-hidden="true" />
          <span className="bloom -right-24 -top-24 h-56 w-56 bg-l-b opacity-30" aria-hidden="true" />
          <div className="relative flex items-center justify-between gap-4">
            <h2 id="wallet-title" className="display text-[27px]">
              {pairing ? "Scan with your phone" : "Connect a wallet"}
            </h2>
            <button
              type="button"
              onClick={() => dialog.current?.close()}
              aria-label="Close"
              className="grid size-10 shrink-0 place-items-center rounded-full bg-white/[0.08] transition-colors hover:bg-white/[0.16]"
            >
              <svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true">
                <path d="m3.5 3.5 9 9M12.5 3.5l-9 9" />
              </svg>
            </button>
          </div>

          {pairing ? (
            <div className="relative mt-5">
              {uri ? (
                <div className="relative">
                  <Qr value={uri} />
                  {old && phone ? (
                    <div className="absolute inset-0 mx-auto grid max-w-[328px] place-items-center rounded-[22px] bg-white/90">
                      <button type="button" className="btn btn-ink" onClick={() => pick(phone)}>
                        <Lbl>New code</Lbl>
                      </button>
                    </div>
                  ) : null}
                </div>
              ) : (
                <div className="wallet-wait mx-auto aspect-square w-full max-w-[328px] rounded-[22px]" role="status" aria-label="Preparing the code" />
              )}
              <p className="mx-auto mt-5 max-w-[20rem] text-balance text-center text-[15px] text-mist">
                Open MetaMask, tap its scan icon and point it at this code. Then approve the connection there.
              </p>
              <button type="button" onClick={back} className="btn btn-ghost mx-auto mt-5 !flex !h-10 w-fit !px-5 !text-[14px]">
                <Lbl>Other wallets</Lbl>
              </button>
            </div>
          ) : (
            <div className="relative mt-5 flex flex-col gap-2">
              {inBrowser.map((c) => (
                <button key={c.uid} type="button" className={ROW} onClick={() => pick(c)} disabled={picked === c.id}>
                  <RowBody
                    // eslint-disable-next-line @next/next/no-img-element -- wallet icons are data URIs
                    icon={c.icon ? <img src={c.icon} alt="" width={44} height={44} /> : <Browser />}
                    name={c.id === "injected" ? "This browser's wallet" : c.name}
                    about={picked === c.id ? "Approve it in your wallet" : undefined}
                    end={picked === c.id ? <span className="wallet-spin" aria-hidden="true" /> : null}
                  />
                </button>
              ))}
              {phone && !(onPhone && inBrowser.length) ? (
                <button type="button" className={ROW} onClick={() => pick(phone)} disabled={picked === PHONE_ID && !onPhone}>
                  <RowBody
                    icon={<Phone />}
                    name={onPhone ? "MetaMask" : "MetaMask on your phone"}
                    about={onPhone ? "Opens the app to approve" : "Scan a code, approve on the phone"}
                    end={picked === PHONE_ID ? <span className="wallet-spin" aria-hidden="true" /> : null}
                  />
                </button>
              ) : null}
              {onPhone && !inBrowser.length ? (
                <>
                  <a className={ROW} href={trustLink(here)}>
                    <RowBody icon={<Phone />} name="Trust Wallet" about="Reopens this page inside the app" />
                  </a>
                  <div className="mt-2 flex items-center justify-between gap-4 rounded-2xl px-4 py-3 shadow-[inset_0_0_0_1px_rgb(255_255_255/0.1)]">
                    <p className="text-[14px] leading-snug text-mist">Another wallet? Open this page in its browser.</p>
                    <CopyText text={here} label="Copy link" className="btn btn-ghost !h-9 shrink-0 !px-4 !text-[13.5px]" />
                  </div>
                </>
              ) : null}
              {!onPhone && !inBrowser.length ? (
                <p className="mt-2 px-1 text-[14.5px] text-mist">
                  No wallet in this browser yet. Get{" "}
                  <a className="link !text-white" href="https://rabby.io" target="_blank" rel="noreferrer">
                    Rabby
                  </a>{" "}
                  or{" "}
                  <a className="link !text-white" href="https://metamask.io/download" target="_blank" rel="noreferrer">
                    MetaMask
                  </a>
                  , then reload this page.
                </p>
              ) : null}
            </div>
          )}
          <p role="status" className={`relative text-[14.5px] text-l-r ${problem ? "mt-4" : ""}`}>
            {problem}
          </p>
        </div>
      </dialog>
    </>
  );
}
