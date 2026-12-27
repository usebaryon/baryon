"use client";

import { Suspense, useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { erc20Abi, formatUnits, isAddressEqual, parseUnits, zeroAddress, type Address } from "viem";
import { useConnect, useConnection, useConnectors, useDisconnect, useSwitchChain } from "wagmi";
import { factoryAbi, vaultAbi } from "@/lib/abi";
import { explorer, FACTORY, publicClient, robinhood, USDG, USDG_DECIMALS } from "@/lib/chain";
import { MARKETS, type Market } from "@/lib/markets";
import { useQuotes } from "@/components/quotes";
import { fmtTotal, fmtUsd, LiveDot, Price, Tape } from "@/components/Tape";
import { Baryon3D } from "@/components/Baryon3D";
import { Go, Lbl } from "@/components/Btn";
import { Roll } from "@/components/Roll";
import { Paper } from "@/components/PageHero";
import { Alerts } from "./Alerts";
import { Chat } from "./Chat";
import { REOWN_ID } from "./Providers";
import { ReownConnect } from "./ReownConnect";
import { DeskLog, Orders, TelegramLink, useSigner } from "./Orders";
import { LIST_DETAIL } from "@/lib/message";
import { Allocation, Amount, Meter, Range, Segmented, Toggle } from "./ui";
import { Toasts, TxButton, TxError, useTx } from "./tx";
import { costBasis, gain, signed, useFills, type Basis } from "./fills";
import { nextDeskRun } from "@/lib/schedule";
import { nextUtcMidnight, until } from "@/lib/rules";
import { ValueChart } from "./ValueChart";
import { STANCE_TONE, useTodayNotes, type BriefNote } from "./brief";

const short = (a: string) => `${a.slice(0, 6)}…${a.slice(-4)}`;
const usd = (n: bigint) => Number(formatUnits(n, USDG_DECIMALS));

// ------------------------------------------------------------------ vault reads

export type VaultView = {
  address: Address;
  owner: Address;
  executor: Address;
  maxTrade: bigint;
  dailyCap: bigint;
  band: number;
  remaining: bigint;
  feeBps: number;
  usdg: bigint;
  holdings: { market: Market; allowed: boolean; balance: bigint }[];
};

async function readVaultView(address: Address): Promise<VaultView> {
  const v = { address, abi: vaultAbi } as const;
  const [head, fees, bals] = await Promise.all([
    publicClient.multicall({
      allowFailure: false,
      contracts: [
        { ...v, functionName: "owner" },
        { ...v, functionName: "executor" },
        { ...v, functionName: "limits" },
        { ...v, functionName: "remainingToday" },
        { ...v, functionName: "feeBps" },
        {
          address: USDG,
          abi: erc20Abi,
          functionName: "balanceOf",
          args: [address],
        },
      ],
    }),
    publicClient.multicall({
      allowFailure: false,
      contracts: MARKETS.map((m) => ({ ...v, functionName: "marketFee", args: [m.token] }) as const),
    }),
    publicClient.multicall({
      allowFailure: false,
      contracts: MARKETS.map(
        (m) =>
          ({
            address: m.token,
            abi: erc20Abi,
            functionName: "balanceOf",
            args: [address],
          }) as const,
      ),
    }),
  ]);
  const [owner, executor, limits, remaining, feeBps, usdg] = head as unknown[];
  const rest = MARKETS.flatMap((_, i) => [fees[i], bals[i]]) as unknown[];
  const [maxTrade, dailyCap, band] = limits as [bigint, bigint, number];
  return {
    address,
    owner: owner as Address,
    executor: executor as Address,
    maxTrade,
    dailyCap,
    band,
    remaining: remaining as bigint,
    feeBps: Number(feeBps),
    usdg: usdg as bigint,
    holdings: MARKETS.map((market, i) => ({
      market,
      allowed: Number(rest[i * 2]) !== 0,
      balance: rest[i * 2 + 1] as bigint,
    })),
  };
}

// ------------------------------------------------------------------ page

export function Desk({ footer }: { footer?: ReactNode }) {
  const { address, isConnected, chainId } = useConnection();
  const connectors = useConnectors();
  const connect = useConnect();
  const disconnect = useDisconnect();
  const switchChain = useSwitchChain();
  const [picked, setPicked] = useState<string | null>(null);
  // When wallets announce themselves, the generic "injected" entry is a duplicate.
  const announced = connectors.some((c) => c.type === "injected" && c.id !== "injected");
  const wallets = connectors.filter((c) => !(announced && c.id === "injected"));
  const [vaultState, setVaultState] = useState<{
    owner: string;
    list: Address[];
  } | null>(null);
  const [selected, setSelected] = useState<Address | null>(null);
  const [opening, setOpening] = useState(false);
  const [tick, setTick] = useState(0);
  const loadVaults = useCallback(() => setTick((t) => t + 1), []);

  useEffect(() => {
    if (!address) return;
    let live = true;
    const read = FACTORY
      ? (publicClient.readContract({
          address: FACTORY,
          abi: factoryAbi,
          functionName: "vaults",
          args: [address],
        }) as Promise<Address[]>)
      : Promise.resolve([] as Address[]);
    read
      .catch(() => [] as Address[])
      .then((list) => {
        if (!live) return;
        setVaultState({ owner: address, list });
        setSelected((s) => (s && list.some((x) => isAddressEqual(x, s)) ? s : (list[list.length - 1] ?? null)));
      });
    return () => {
      live = false;
    };
  }, [address, tick]);
  const vaults = vaultState && address && vaultState.owner === address ? vaultState.list : null;

  if (!isConnected || !address) {
    return (
      <>
        <section className="on-dark relative overflow-hidden bg-void text-white">
          <span className="bloom -left-40 -top-40 h-[28rem] w-[28rem] bg-l-r opacity-[0.1]" aria-hidden="true" />
          <div className="grain" aria-hidden="true" />
          <div className="relative mx-auto grid w-full max-w-[1320px] items-center gap-4 px-5 pb-24 pt-24 sm:px-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,560px)] lg:gap-10 lg:pb-28 lg:pt-28">
            <div className="order-2 lg:order-1">
              <div className="hero-line">
                <p className="flex items-center gap-2.5 text-[14px] font-semibold text-white/80">
                  <i className="dot" style={{ background: "#fff", boxShadow: "0 0 14px #fff" }} />
                  Your vault
                </p>
              </div>
              <h1 className="display mt-5 text-[clamp(44px,6vw,88px)]">
                <span className="hero-line" style={{ animationDelay: "100ms" }}>
                  Connect the wallet
                </span>{" "}
                <span className="hero-line text-white/45" style={{ animationDelay: "220ms" }}>
                  that will own it.
                </span>
              </h1>
              <p className="lede load-in mt-6 max-w-[34rem] text-mist" style={{ animationDelay: "360ms" }}>
                It signs your orders and is the only address that can withdraw.
              </p>
              <div className="load-in mt-9 flex flex-wrap gap-3" style={{ animationDelay: "480ms" }}>
                {REOWN_ID ? <ReownConnect /> : null}
                {REOWN_ID ? null : wallets.map((c, i) => (
                  <button
                    key={c.uid}
                    className={`btn ${i === 0 ? "btn-quark" : "btn-ghost"} gap-2`}
                    onClick={() => {
                      setPicked(c.uid);
                      connect.mutate({ connector: c });
                    }}
                    disabled={connect.isPending}
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element -- wallet icons are data URIs */}
                    {c.icon ? <img src={c.icon} alt="" width={18} height={18} className="rounded-[4px]" /> : null}
                    <Lbl>{connect.isPending && picked === c.uid ? "Check your wallet" : c.id === "injected" ? "Connect wallet" : c.id === "walletConnect" ? "WalletConnect" : c.name}</Lbl>
                    {i === 0 ? <Go /> : null}
                  </button>
                ))}
              </div>
              <p className="load-in mt-6 text-[14px] text-mist" style={{ animationDelay: "560ms" }}>
                No wallet yet?{" "}
                <a className="link !text-white" href="/demo">
                  Practice with pretend USDG first
                </a>
                .
              </p>
              {connect.error ? (
                <p className="mt-4 text-[14px] text-l-r">
                  {/provider not found/i.test(connect.error.message) ? "No browser wallet found. Install Rabby or MetaMask, then reload this page." : connect.error.message.split("\n")[0]}
                </p>
              ) : null}
            </div>
            {/* the baryon sits in the chamber itself: no frame, its edges fall off into the dark */}
            <div
              className="load-in order-1 mx-auto aspect-square w-full max-w-[300px] [mask-image:radial-gradient(closest-side,#000_62%,transparent)] sm:max-w-[420px] lg:order-2 lg:max-w-[560px]"
              style={{ animationDelay: "150ms" }}
            >
              <Baryon3D seed="baryon" background="#07090c" interactive />
            </div>
          </div>
        </section>
        <Paper>
          <div className="mx-auto w-full max-w-[1320px] px-5 pb-24 pt-14 sm:px-8 sm:pt-16">
            <Tape />
          </div>
          {footer}
        </Paper>
      </>
    );
  }

  const wrongChain = chainId !== robinhood.id;

  return (
    <>
      <section className="on-dark relative overflow-hidden bg-void pb-20 pt-28 text-white sm:pt-32">
        <span className="bloom -left-40 -top-40 h-[26rem] w-[26rem] bg-l-g opacity-[0.1]" aria-hidden="true" />
        <span className="bloom -bottom-48 right-0 h-[24rem] w-[30rem] bg-l-b opacity-[0.12]" aria-hidden="true" />
        <div className="grain" aria-hidden="true" />
        <div className="relative mx-auto w-full max-w-[1320px] px-5 sm:px-8">
          <div className="flex flex-wrap items-end justify-between gap-6">
            <div>
              <p className="flex items-center gap-2.5 text-[14px] font-semibold text-white/80">
                <i className="dot" style={{ background: "#fff", boxShadow: "0 0 14px #fff" }} />
                Your desk
              </p>
              <h1 className="display mt-4 text-[clamp(40px,5vw,72px)]">
                {opening || vaults?.length === 0 ? "Open a vault." : "Your vault."} <span className="text-white/45">Only you can empty it.</span>
              </h1>
            </div>
            <div className="flex items-center gap-3 rounded-full bg-white/[0.06] py-1.5 pl-4 pr-1.5 shadow-[inset_0_0_0_1px_rgb(255_255_255/0.1)]">
              <span className="data text-[12.5px] text-white/75">{short(address)}</span>
              <button className="btn btn-ghost !h-8 !px-3.5 text-[13px]" onClick={() => disconnect.mutate({})}>
                <Lbl>Disconnect</Lbl>
              </button>
            </div>
          </div>
          <div className="mt-8 flex flex-wrap items-center gap-2">
            {(vaults ?? []).map((v, i) => {
              const on = !!selected && isAddressEqual(selected, v) && !opening;
              return (
                <button
                  key={v}
                  onClick={() => {
                    setSelected(v);
                    setOpening(false);
                  }}
                  aria-pressed={on}
                  className={`data rounded-full px-4 py-2 text-[12.5px] transition-colors ${on ? "bg-white text-void" : "bg-white/[0.06] text-white/75 shadow-[inset_0_0_0_1px_rgb(255_255_255/0.12)] hover:bg-white/[0.12]"}`}
                >
                  Vault {i + 1} · {short(v)}
                </button>
              );
            })}
            {/* only offered while a vault is on screen: with the form open, the form is the way to open one */}
            {vaults?.length && !opening ? (
              <button
                onClick={() => setOpening(true)}
                className="rounded-full px-4 py-2 text-[14px] text-white/75 shadow-[inset_0_0_0_1px_rgb(255_255_255/0.25)] transition-colors hover:bg-white/[0.08]"
              >
                + Open another vault
              </button>
            ) : null}
          </div>
        </div>
      </section>

      <Paper>
        <div className="mx-auto w-full max-w-[1320px] px-5 pb-24 pt-12 sm:px-8 sm:pt-14">
          {wrongChain ? (
            <div className="sheet mb-6 flex flex-col gap-3 p-6 sm:flex-row sm:items-center sm:justify-between">
              <p>Your wallet is on another network. Vaults live on Robinhood Chain.</p>
              <button className="btn btn-ink" onClick={() => switchChain.mutate({ chainId: robinhood.id })}>
                <Lbl>Switch to Robinhood Chain</Lbl>
              </button>
            </div>
          ) : null}

          {vaults === null ? (
            <DeskSkeleton />
          ) : opening || vaults.length === 0 ? (
            <OpenVault
              onOpened={() => {
                // land on the vault just opened, which the factory lists last
                setSelected(null);
                setOpening(false);
                loadVaults();
              }}
            />
          ) : selected ? (
            <VaultPanel key={selected} address={selected} owner={address} />
          ) : (
            <DeskSkeleton />
          )}
        </div>
        {footer}
      </Paper>
      <Toasts />
    </>
  );
}

/** Stands in for the desk while it loads, in the shape of the cards that will replace it. */
function DeskSkeleton() {
  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_380px]" aria-busy="true" aria-label="Loading your vault">
      <div className="flex min-w-0 flex-col gap-6">
        <div className="skeleton skeleton-dark h-[248px]" />
        <div className="skeleton h-[320px]" />
        <div className="skeleton h-[180px] max-lg:hidden" />
      </div>
      <div className="flex flex-col gap-6">
        <div className="skeleton h-[300px]" />
        <div className="skeleton skeleton-dark h-[260px] max-lg:hidden" />
      </div>
    </div>
  );
}

// ------------------------------------------------------------------ open a vault

function OpenVault({ onOpened }: { onOpened: () => void }) {
  const tx = useTx();
  const [picked, setPicked] = useState<string[]>(["NVDA", "SPY", "QQQ", "AAPL"]);
  const [maxTrade, setMaxTrade] = useState("100");
  const [daily, setDaily] = useState("300");
  const [band, setBand] = useState("1");
  const [agentsOn, setAgentsOn] = useState(true);

  const problem = useMemo(() => {
    const m = Number(maxTrade);
    const d = Number(daily);
    const b = Number(band);
    if (!picked.length) return "Pick at least one stock.";
    if (!(m >= 1)) return "Size per trade must be at least $1.";
    if (!(d >= m)) return "The daily budget must be at least the size per trade.";
    if (!(b >= 0.1 && b <= 5)) return "The price band must be between 0.1% and 5%.";
    return null;
  }, [picked, maxTrade, daily, band]);

  const open = async () => {
    if (!FACTORY || problem) return;
    const ms = MARKETS.filter((m) => picked.includes(m.symbol));
    const ok = await tx.run("Open vault", (w) =>
      w.writeContract({
        address: FACTORY!,
        abi: factoryAbi,
        functionName: "openVault",
        args: [
          {
            maxTrade: parseUnits(maxTrade, USDG_DECIMALS),
            dailyCap: parseUnits(daily, USDG_DECIMALS),
            maxSlippageBps: Math.round(Number(band) * 100),
          },
          ms.map((m) => m.token),
          ms.map((m) => m.fee),
          agentsOn,
        ],
        chain: robinhood,
        account: w.account,
      }),
    );
    if (ok) onOpened();
  };

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_400px]">
      <div className="sheet p-6 sm:p-10">
        <h2 className="display text-[clamp(30px,3.6vw,44px)]">Your limits</h2>
        <p className="mt-3 max-w-xl text-graphite/70">The contract checks every agent trade against these. You can change any of them later.</p>

        <fieldset className="mt-10">
          <div className="flex items-baseline justify-between gap-3">
            <legend className="font-semibold">Stocks the agents may trade</legend>
            <span className="flex gap-3 text-[13.5px]">
              <button type="button" className="link" onClick={() => setPicked(MARKETS.map((m) => m.symbol))}>
                All
              </button>
              <button type="button" className="link" onClick={() => setPicked([])}>
                None
              </button>
            </span>
          </div>
          <div className="mt-4 flex flex-wrap gap-2">
            {MARKETS.map((m) => {
              const on = picked.includes(m.symbol);
              return (
                <button type="button" key={m.symbol} aria-pressed={on} title={m.name} onClick={() => setPicked((p) => (on ? p.filter((x) => x !== m.symbol) : [...p, m.symbol]))} className="pick data">
                  <span className="tick" aria-hidden="true">
                    <svg viewBox="0 0 12 12" width="12" height="12" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                      <path d="m2.5 6.2 2.3 2.3 4.7-5" />
                    </svg>
                  </span>
                  {m.symbol}
                </button>
              );
            })}
          </div>
        </fieldset>

        <div className="mt-10 grid grid-cols-1 gap-6 sm:grid-cols-2">
          <label className="block">
            <span className="font-semibold">Size per trade</span>
            <span className="mt-0.5 block text-[13.5px] text-graphite/65">The most one trade can move</span>
            <div className="mt-3">
              <Amount value={maxTrade} onChange={setMaxTrade} unit="USDG" label="Size per trade in USDG" />
            </div>
          </label>
          <label className="block">
            <span className="font-semibold">Daily budget</span>
            <span className="mt-0.5 block text-[13.5px] text-graphite/65">All agent trades in one UTC day</span>
            <div className="mt-3">
              <Amount value={daily} onChange={setDaily} unit="USDG" label="Daily budget in USDG" />
            </div>
          </label>
        </div>

        <div className="mt-8">
          <div className="flex items-baseline justify-between gap-3">
            <span>
              <span className="font-semibold">Price band</span>
              <span className="mt-0.5 block text-[13.5px] text-graphite/65">How far a fill may sit from the pool&apos;s 30-minute average</span>
            </span>
            <span className="display text-[28px] leading-none">{Number(band).toFixed(1)}%</span>
          </div>
          <div className="mt-4">
            <Range value={Number(band)} onChange={(x) => setBand(String(x))} min={0.1} max={5} step={0.1} label="Price band" format={(x) => `${x.toFixed(1)}%`} />
          </div>
        </div>

        <div className="mt-8 flex items-center justify-between gap-6 rounded-2xl bg-table p-5">
          <span>
            <span className="font-semibold">Switch the agents on now</span>
            <span className="block text-[13.5px] text-graphite/65">Leave this off to fund the vault and write orders first.</span>
          </span>
          <Toggle checked={agentsOn} onChange={setAgentsOn} label="Switch the agents on now" />
        </div>

        <div className="mt-10">
          {FACTORY ? (
            <TxButton tx={tx} onClick={open} disabled={Boolean(problem) || !tx.ready} done="Vault opened" go className={`btn btn-ink ${tx.phase === "idle" ? "has-go" : ""}`}>
              Open vault
            </TxButton>
          ) : (
            <p className="text-graphite/70">Vaults open as soon as the BARYON factory is live on Robinhood Chain.</p>
          )}
          {problem ? <p className="mt-3 text-[14px] text-ink-r">{problem}</p> : null}
          <TxError tx={tx} />
        </div>
      </div>
      <aside className="film on-dark relative hidden overflow-hidden lg:block">
        <div className="absolute inset-0">
          <Baryon3D seed={picked.join(",") || "baryon"} />
        </div>
        <div className="relative p-6">
          <span className="label">Your vault, before it opens</span>
          <p className="data mt-2 text-[13px] text-white/75">
            {picked.length} {picked.length === 1 ? "stock" : "stocks"} · ${maxTrade || 0} a trade · ${daily || 0} a day · {Number(band).toFixed(1)}%
          </p>
        </div>
      </aside>
    </div>
  );
}

// ------------------------------------------------------------------ one vault

function VaultPanel({ address, owner }: { address: Address; owner: Address }) {
  const [v, setV] = useState<VaultView | null>(null);
  const [failed, setFailed] = useState(false);
  const [defaultExec, setDefaultExec] = useState<Address | null>(null);
  const { quotes, live, at } = useQuotes();

  const [tick, setTick] = useState(0);
  const load = useCallback(() => setTick((t) => t + 1), []);

  useEffect(() => {
    let live = true;
    let retry = 0;
    readVaultView(address)
      .then((x) => {
        if (!live) return;
        setV(x);
        setFailed(false);
      })
      .catch(() => {
        if (!live) return;
        setFailed(true);
        // a slow or dropped RPC answer: try again soon instead of waiting for the 30-second refresh
        retry = window.setTimeout(() => setTick((t) => t + 1), 4000);
      });
    return () => {
      live = false;
      window.clearTimeout(retry);
    };
  }, [address, tick]);

  useEffect(() => {
    const id = setInterval(() => setTick((t) => t + 1), 30_000);
    if (FACTORY) {
      publicClient
        .readContract({
          address: FACTORY,
          abi: factoryAbi,
          functionName: "defaultExecutor",
        })
        .then((a) => setDefaultExec(a as Address))
        .catch(() => {});
    }
    return () => clearInterval(id);
  }, []);

  if (failed && !v)
    return (
      <div>
        <p role="alert" className="mb-6 text-ink-r">
          Could not read this vault from Robinhood Chain. Trying again…
        </p>
        <DeskSkeleton />
      </div>
    );
  if (!v) return <DeskSkeleton />;

  return <VaultBody v={v} owner={owner} defaultExec={defaultExec} quotes={quotes} live={live} at={at} load={load} />;
}

function VaultBody({ v, owner, defaultExec, quotes, live, at, load }: { v: VaultView; owner: Address; defaultExec: Address | null; quotes: ReturnType<typeof useQuotes>["quotes"]; live: boolean; at: number; load: () => void }) {
  const isOwner = isAddressEqual(v.owner, owner);
  const agentsOn = !isAddressEqual(v.executor, zeroAddress);
  const priced = v.holdings.map((h) => {
    const q = quotes?.find((x) => x.symbol === h.market.symbol);
    const units = Number(formatUnits(h.balance, 18));
    return { ...h, units, value: q ? units * q.price : null };
  });
  const total = usd(v.usdg) + priced.reduce((s, h) => s + (h.value ?? 0), 0);
  const [fillTick, setFillTick] = useState(0);
  const fills = useFills(v.address, fillTick);
  const basis = useMemo(() => costBasis(fills ?? []), [fills]);
  const notes = useTodayNotes();
  const [orderCount, setOrderCount] = useState<number | null>(null);
  const funded = v.usdg > 0n || v.holdings.some((h) => h.balance > 0n);

  return (
    // Two columns on desktop. Below that the two columns dissolve into one list, ordered so the
    // limits sit right under the vault and the long desk log comes last.
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_380px]">
      <div className="contents lg:flex lg:min-w-0 lg:flex-col lg:gap-6">
        <div id="vault-summary" className="film on-dark relative grid gap-6 overflow-hidden p-6 text-white max-lg:order-1 sm:grid-cols-[200px_1fr] sm:items-center sm:p-8">
          <span className="bloom -right-20 -top-24 h-72 w-72 bg-l-b opacity-25" aria-hidden="true" />
          <div className="relative aspect-square w-full max-w-[200px] [mask-image:radial-gradient(closest-side,#000_65%,transparent)]">
            <Baryon3D seed={v.address} />
          </div>
          <div className="relative min-w-0">
            <div className="flex items-center gap-2">
              <span className="label">Vault · {short(v.address)}</span>
              <CopyAddress address={v.address} />
            </div>
            <div className="display mt-2 text-[clamp(40px,5vw,64px)] leading-none tabular-nums">
              <Roll text={`$${fmtTotal(total)}`} />
            </div>
            <p className="mt-2.5 flex items-center gap-2.5 text-[14px] text-mist">
              <LiveDot on={live} />
              USDG plus stocks at live pool prices
            </p>
            <div className="mt-6 flex flex-wrap items-center gap-x-6 gap-y-3">
              <AgentsSwitch v={v} on={agentsOn} defaultExec={defaultExec} isOwner={isOwner} onDone={load} />
              <a className="link text-[14px] text-mist" href={explorer(`address/${v.address}`)} target="_blank" rel="noreferrer">
                View on the explorer
              </a>
              <ShareVault address={v.address} />
              <a className="link text-[14px] text-mist" href={`/v/${v.address}/report`}>
                Monthly report
              </a>
              {isOwner ? <BoardToggle vault={v.address} /> : null}
            </div>
            {agentsOn ? <DeskClock /> : null}
          </div>
        </div>

        {isOwner && orderCount !== null && !(funded && orderCount > 0 && agentsOn) ? (
          <div className="min-w-0 max-lg:order-1">
            <GetStarted funded={funded} orders={orderCount} agentsOn={agentsOn} />
          </div>
        ) : null}
        <div className="min-w-0 max-lg:order-3">
          <ValueChart vault={v.address} tick={fillTick} now={quotes && priced.every((h) => h.value !== null) ? { at, usd: total } : null} />
        </div>
        <div className="min-w-0 max-lg:order-3">
          <Holdings v={v} priced={priced} basis={fills ? basis : null} notes={notes} />
        </div>
        {isOwner ? (
          <div className="min-w-0 max-lg:order-4">
            <Funds v={v} owner={owner} onDone={load} />
          </div>
        ) : null}
        <div className="min-w-0 max-lg:order-5">
          <Orders
            vault={v.address}
            isOwner={isOwner}
            onCount={setOrderCount}
            allowed={v.holdings.filter((h) => h.allowed).map((h) => h.market.symbol)}
            maxTrade={usd(v.maxTrade)}
            fills={fills}
            quotes={quotes}
            notes={notes}
            agentsOn={agentsOn}
            remainingToday={usd(v.remaining)}
            idleUsd={usd(v.usdg)}
            holdings={quotes ? [{ name: "USDG", usd: usd(v.usdg) }, ...priced.map((h) => ({ name: h.market.symbol, usd: h.value ?? 0 }))] : null}
          />
        </div>
        <div className="min-w-0 max-lg:order-8">
          <DeskLog
            vault={v.address}
            onTrade={() => {
              load();
              setFillTick((t) => t + 1);
            }}
          />
        </div>
      </div>

      <div className="contents lg:flex lg:flex-col lg:gap-6">
        <div className="min-w-0 max-lg:order-2">
          <Limits v={v} isOwner={isOwner} onDone={load} />
        </div>
        <div className="min-w-0 empty:hidden max-lg:order-6">
          <Alerts vault={v.address} isOwner={isOwner} quotes={quotes} />
        </div>
        <div className="min-w-0 max-lg:order-6">
          <Chat vault={v.address} />
        </div>
        <div className="min-w-0 empty:hidden max-lg:order-7">
          <Suspense fallback={null}>
            <TelegramLink vault={v.address} isOwner={isOwner} />
          </Suspense>
        </div>
      </div>
    </div>
  );
}

function AgentsSwitch({ v, on, defaultExec, isOwner, onDone }: { v: VaultView; on: boolean; defaultExec: Address | null; isOwner: boolean; onDone: () => void }) {
  const tx = useTx();
  const flip = async () => {
    const next = on ? zeroAddress : defaultExec;
    if (!next) return;
    if (
      await tx.run(
        on ? "Switch agents off" : "Switch agents on",
        (w) =>
          w.writeContract({
            address: v.address,
            abi: vaultAbi,
            functionName: "setExecutor",
            args: [next],
            chain: robinhood,
            account: w.account,
          }),
        on ? "Agents switched off" : "Agents switched on",
      )
    )
      onDone();
  };
  return (
    <>
      <div className="flex items-center gap-3">
        {isOwner ? <Toggle tone="dark" checked={on} onChange={flip} disabled={tx.busy || (!on && !defaultExec)} label={on ? "Switch the agents off" : "Switch the agents on"} /> : null}
        <span className={`flex items-center gap-2 text-[14.5px] font-semibold ${on ? "text-l-g" : "text-mist"}`}>
          <span className={`size-2 rounded-full ${on ? "bg-l-g shadow-[0_0_10px_var(--color-l-g)]" : "bg-white/30"}`} />
          Agents {on ? "on" : "off"}
        </span>
      </div>
      {/* the result gets its own line under the switch and the explorer link */}
      <TxError tx={tx} dark className="order-last basis-full" />
    </>
  );
}

/** The daily budget starts over at 00:00 UTC, as the vault counts days. */
function BudgetReset() {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 30_000);
    return () => window.clearInterval(id);
  }, []);
  return <p className="data mt-2.5 text-[12px] text-pencil">Starts over in {until(nextUtcMidnight(now), now)}, at 00:00 UTC</p>;
}

/** When the desk next walks the orders, counting down on the minute. */
function DeskClock() {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 15_000);
    return () => window.clearInterval(id);
  }, []);
  const min = Math.ceil((nextDeskRun(now) - now) / 60_000);
  return (
    <p className="data mt-3 flex items-center gap-2 text-[12.5px] text-mist">
      <span className="desk-pulse" aria-hidden="true" />
      Next desk check {min <= 1 ? "in under a minute" : `in ${min} min`}
    </p>
  );
}

/** Copies the vault address; the icon turns into a tick for a moment. */
function CopyAddress({ address }: { address: string }) {
  const [done, setDone] = useState(false);
  return (
    <button
      type="button"
      onClick={async () => {
        await navigator.clipboard.writeText(address).catch(() => {});
        setDone(true);
        window.setTimeout(() => setDone(false), 1600);
      }}
      className="flex h-6 items-center gap-1 rounded-full px-1.5 text-[11.5px] text-mist transition-colors hover:bg-white/10 hover:text-white"
      aria-label={done ? "Address copied" : "Copy the vault address"}
    >
      {done ? (
        <>
          <svg viewBox="0 0 16 16" width="12" height="12" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="m3.5 8.4 2.9 2.9 6.1-6.6" />
          </svg>
          <span aria-hidden="true">Copied</span>
        </>
      ) : (
        <svg viewBox="0 0 16 16" width="12" height="12" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
          <rect x="5.5" y="5.5" width="8" height="8" rx="2" />
          <path d="M10.5 3.5v-.5a1.5 1.5 0 0 0-1.5-1.5H4A1.5 1.5 0 0 0 2.5 3v5A1.5 1.5 0 0 0 4 9.5h.5" />
        </svg>
      )}
    </button>
  );
}

/** The three things a new vault needs before the desk does anything, ticked off as they happen. */
function GetStarted({ funded, orders, agentsOn }: { funded: boolean; orders: number; agentsOn: boolean }) {
  const go = (selector: string, focus: string) => {
    const el = document.querySelector<HTMLElement>(selector);
    if (!el) return;
    el.scrollIntoView({
      behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth",
      block: "center",
    });
    window.setTimeout(() => document.querySelector<HTMLElement>(focus)?.focus({ preventScroll: true }), 350);
  };
  const steps = [
    {
      done: funded,
      title: "Fund the vault",
      text: "Send USDG, or stocks you already hold.",
      cta: "Deposit",
      q: "q-b",
      act: () => go("#funds", "#funds input"),
    },
    {
      done: orders > 0,
      title: "Write an order",
      text: "In plain words. You sign it, the Trader repeats it back.",
      cta: "Write one",
      q: "q-g",
      act: () => go("#orders", "#order"),
    },
    {
      done: agentsOn,
      title: "Switch the agents on",
      text: "They trade only inside your limits.",
      cta: "Switch on",
      q: "q-r",
      act: () => go("#vault-summary", "#vault-summary [role=switch]"),
    },
  ];
  const count = steps.filter((s) => s.done).length;
  return (
    <section className="sheet p-6 sm:p-8" aria-labelledby="get-started">
      <div className="flex flex-wrap items-baseline justify-between gap-3">
        <h2 id="get-started" className="display text-[24px]">
          Three steps, <span className="text-graphite/50">then the desk runs.</span>
        </h2>
        <span className="data text-[12.5px] text-pencil">{count} of 3 done</span>
      </div>
      <div className="mt-4">
        <Meter used={count} total={3} label="Setup steps done" />
      </div>
      <ol className="mt-6 grid grid-cols-1 gap-3 md:grid-cols-3">
        {steps.map((s) => (
          <li key={s.title} className={`${s.q} flex flex-col rounded-2xl bg-table p-4 transition-opacity ${s.done ? "opacity-60" : ""}`}>
            <div className="flex items-center gap-2.5">
              <span className={`grid size-6 shrink-0 place-items-center rounded-full ${s.done ? "bg-ink-g text-white" : "shadow-[inset_0_0_0_1.5px_var(--q)]"}`} aria-hidden="true">
                {s.done ? (
                  <svg viewBox="0 0 16 16" width="12" height="12" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                    <path d="m3.5 8.4 2.9 2.9 6.1-6.6" />
                  </svg>
                ) : null}
              </span>
              <h3 className={`font-semibold ${s.done ? "line-through decoration-graphite/30" : ""}`}>
                {s.title}
                <span className="sr-only">{s.done ? " (done)" : ""}</span>
              </h3>
            </div>
            <p className="mt-2 flex-1 text-[13.5px] text-graphite/70">{s.text}</p>
            {!s.done ? (
              <button
                type="button"
                onClick={s.act}
                className="mt-3 self-start rounded-full bg-white px-3.5 py-1.5 text-[13px] font-semibold shadow-[inset_0_0_0_1px_var(--color-rule)] transition-colors hover:bg-graphite hover:text-white"
              >
                {s.cta}
              </button>
            ) : null}
          </li>
        ))}
      </ol>
    </section>
  );
}

function Holdings({
  v,
  priced,
  basis,
  notes,
}: {
  v: VaultView;
  priced: {
    market: Market;
    allowed: boolean;
    balance: bigint;
    units: number;
    value: number | null;
  }[];
  basis: Map<string, Basis> | null;
  notes: Map<string, BriefNote> | null;
}) {
  const rows = priced.filter((h) => h.allowed || h.balance > 0n);
  const held = rows.filter((h) => h.balance > 0n);
  const empty = rows.filter((h) => h.balance === 0n);
  const [showEmpty, setShowEmpty] = useState(false);
  const gains = new Map(held.map((h) => [h.market.symbol, gain(basis?.get(h.market.symbol), h.units, h.value !== null && h.units ? h.value / h.units : null)]));
  const tracked = [...gains.values()].filter((g) => g !== null);
  const net = tracked.reduce((s, g) => s + g.usd, 0);
  const netCost = tracked.reduce((s, g) => s + g.avg * g.units, 0);
  const parts = [{ name: "USDG", value: usd(v.usdg) }, ...rows.map((h) => ({ name: h.market.symbol, value: h.value ?? 0 }))];
  return (
    <div className="sheet overflow-hidden">
      <div className="px-6 pb-5 pt-6 sm:px-8">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="display text-[24px]">Holdings</h2>
          {tracked.length ? (
            <span className="data text-[12.5px] text-pencil" title="Gain or loss on the shares the agents bought, against what they paid including the desk fee">
              On agent buys{" "}
              <span className={net >= 0 ? "text-ink-g" : "text-ink-r"}>
                {signed(net)} ({net >= 0 ? "+" : "−"}
                {Math.abs(netCost ? (net / netCost) * 100 : 0).toFixed(2)}%)
              </span>
            </span>
          ) : null}
        </div>
        <div className="mt-4">
          <Allocation parts={parts} />
        </div>
      </div>
      <table className="w-full text-left">
        <thead>
          <tr className="label border-t border-rule">
            <th className="px-6 py-3 font-normal sm:px-8">Asset</th>
            <th className="px-3 py-3 text-right font-normal">Amount</th>
            <th className="px-6 py-3 text-right font-normal sm:px-8">Value</th>
          </tr>
        </thead>
        <tbody className="data text-[13.5px]">
          <tr className="border-t border-rule/70 transition-colors hover:bg-table/60">
            <td className="px-6 py-3.5 font-semibold sm:px-8">USDG</td>
            <td className="px-3 py-3.5 text-right">{fmtUsd(usd(v.usdg))}</td>
            <td className="px-6 py-3.5 text-right sm:px-8">${fmtUsd(usd(v.usdg))}</td>
          </tr>
          {[...held, ...(showEmpty ? empty : [])].map((h) => {
            const g = gains.get(h.market.symbol);
            return (
              <tr key={h.market.symbol} className="border-t border-rule/70 transition-colors hover:bg-table/60">
                <td className="px-6 py-3.5 sm:px-8">
                  <span className="font-semibold">{h.market.symbol}</span>
                  {notes?.get(h.market.symbol) ? (
                    <span
                      className={`mt-1 block w-fit rounded-full px-2 py-0.5 text-[11px] sm:mt-0 sm:ml-2 sm:inline ${STANCE_TONE[notes.get(h.market.symbol)!.stance]}`}
                      title={`Today's brief: ${notes.get(h.market.symbol)!.reason}`}
                    >
                      {notes.get(h.market.symbol)!.stance}
                    </span>
                  ) : null}
                  {!h.allowed ? <span className="mt-1 block w-fit rounded-full bg-table px-2 py-0.5 text-[11px] text-pencil sm:mt-0 sm:ml-2 sm:inline">closed to agents</span> : null}
                </td>
                <td className="px-3 py-3.5 text-right align-top">
                  {h.units
                    ? h.units.toLocaleString("en-US", {
                        maximumFractionDigits: 4,
                      })
                    : "0"}
                  {g ? (
                    <span
                      className="block whitespace-nowrap text-[11.5px] text-pencil"
                      title={g.partial ? "Average cost of the shares the agents bought. Shares you sent in yourself are not counted." : "Average cost per share, desk fee included"}
                    >
                      avg ${fmtUsd(g.avg)}
                      {g.partial ? "*" : ""}
                    </span>
                  ) : null}
                </td>
                <td className="px-6 py-3.5 text-right align-top sm:px-8">
                  {h.value === null ? "—" : h.value === 0 ? "$0.00" : <Price value={h.value} prefix="$" />}
                  {g ? (
                    <span className={`block whitespace-nowrap text-[11.5px] ${g.usd >= 0 ? "text-ink-g" : "text-ink-r"}`} title={`${signed(g.usd)} on the shares the agents bought`}>
                      <span className="max-sm:hidden">{signed(g.usd)} · </span>
                      {g.pct >= 0 ? "+" : "−"}
                      {Math.abs(g.pct).toFixed(2)}%
                    </span>
                  ) : null}
                </td>
              </tr>
            );
          })}
          {empty.length ? (
            <tr className="border-t border-rule/70">
              <td colSpan={3} className="px-6 py-3 sm:px-8">
                <button
                  type="button"
                  onClick={() => setShowEmpty((x) => !x)}
                  aria-expanded={showEmpty}
                  className="group flex w-full items-center justify-between gap-3 text-left font-sans text-[13.5px] text-graphite/70 hover:text-graphite"
                >
                  <span>
                    {showEmpty ? "Hide the stocks with nothing in them" : `${empty.length} open ${empty.length === 1 ? "stock" : "stocks"} with nothing in ${empty.length === 1 ? "it" : "them"} yet`}
                    {!showEmpty ? (
                      <span className="data ml-2 text-[12px] text-pencil">
                        {empty
                          .map((h) => h.market.symbol)
                          .slice(0, 5)
                          .join(" · ")}
                        {empty.length > 5 ? " …" : ""}
                      </span>
                    ) : null}
                  </span>
                  <svg
                    viewBox="0 0 16 16"
                    width="14"
                    height="14"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.8"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    className={`shrink-0 transition-transform duration-300 ${showEmpty ? "rotate-180" : ""}`}
                    aria-hidden="true"
                  >
                    <path d="m4 6 4 4 4-4" />
                  </svg>
                </button>
              </td>
            </tr>
          ) : null}
        </tbody>
      </table>
    </div>
  );
}

function Funds({ v, owner, onDone }: { v: VaultView; owner: Address; onDone: () => void }) {
  const tx = useTx();
  const [mode, setMode] = useState<"deposit" | "withdraw">("deposit");
  const [asset, setAsset] = useState<string>("USDG");
  const [amount, setAmount] = useState("");
  const token = asset === "USDG" ? USDG : MARKETS.find((m) => m.symbol === asset)!.token;
  const decimals = asset === "USDG" ? USDG_DECIMALS : 18;
  const held = asset === "USDG" ? v.usdg : (v.holdings.find((h) => h.market.symbol === asset)?.balance ?? 0n);
  const [walletBal, setWalletBal] = useState<bigint | null>(null);

  useEffect(() => {
    publicClient
      .readContract({
        address: token,
        abi: erc20Abi,
        functionName: "balanceOf",
        args: [owner],
      })
      .then(setWalletBal)
      .catch(() => setWalletBal(null));
  }, [token, owner, tx.hash]);

  let parsed: bigint | null = null;
  try {
    parsed = amount ? parseUnits(amount, decimals) : null;
  } catch {
    parsed = null;
  }
  const max = mode === "deposit" ? walletBal : held;
  const problem = parsed === null ? (amount ? "Enter a number." : null) : parsed === 0n ? "Enter an amount above zero." : max !== null && parsed > max ? "That is more than there is." : null;

  const submit = async () => {
    if (!parsed || problem) return;
    const ok =
      mode === "deposit"
        ? await tx.run(
            `Deposit ${asset}`,
            (w) =>
              w.writeContract({
                address: token,
                abi: erc20Abi,
                functionName: "transfer",
                args: [v.address, parsed!],
                chain: robinhood,
                account: w.account,
              }),
            `Deposited ${amount} ${asset}`,
          )
        : await tx.run(
            `Withdraw ${asset}`,
            (w) =>
              w.writeContract({
                address: v.address,
                abi: vaultAbi,
                functionName: "withdraw",
                args: [token, parsed!, owner],
                chain: robinhood,
                account: w.account,
              }),
            `Withdrew ${amount} ${asset} to your wallet`,
          );
    if (ok) {
      setAmount("");
      onDone();
    }
  };

  return (
    <div id="funds" className="sheet scroll-mt-28 p-6 sm:p-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="display text-[24px]">Move funds</h2>
        <Segmented value={mode} options={["deposit", "withdraw"] as const} onChange={setMode} label="Deposit or withdraw" />
      </div>
      <div className="mt-6 grid grid-cols-1 gap-3 sm:grid-cols-[150px_minmax(0,1fr)]">
        <select className="field data !min-h-[56px] !rounded-2xl" value={asset} onChange={(e) => setAsset(e.target.value)} aria-label="Asset">
          <option>USDG</option>
          {MARKETS.map((m) => (
            <option key={m.symbol}>{m.symbol}</option>
          ))}
        </select>
        <Amount
          value={amount}
          onChange={setAmount}
          unit={asset}
          label="Amount"
          placeholder="0.00"
          action={
            max !== null && max > 0n ? (
              <button type="button" className="rounded-full bg-table px-2.5 py-1 text-[12px] font-semibold hover:bg-rule" onClick={() => setAmount(formatUnits(max, decimals))}>
                Max
              </button>
            ) : null
          }
        />
      </div>
      <div className="mt-4 flex flex-wrap items-center justify-between gap-4">
        <p className="text-[13.5px] text-graphite/65">
          {mode === "deposit"
            ? `In your wallet: ${walletBal === null ? "…" : Number(formatUnits(walletBal, decimals)).toLocaleString("en-US", { maximumFractionDigits: 4 })} ${asset}. Deposits are a plain transfer to the vault.`
            : `In the vault: ${Number(formatUnits(held, decimals)).toLocaleString("en-US", { maximumFractionDigits: 4 })} ${asset}. Withdrawals go to your wallet.`}
        </p>
        <TxButton tx={tx} onClick={submit} disabled={!parsed || Boolean(problem)} done={mode === "deposit" ? "Deposited" : "Withdrawn"}>
          {mode === "deposit" ? "Deposit" : "Withdraw"}
        </TxButton>
      </div>
      {problem ? <p className="mt-2 text-[14px] text-ink-r">{problem}</p> : null}
      <TxError tx={tx} />
    </div>
  );
}

function Limits({ v, isOwner, onDone }: { v: VaultView; isOwner: boolean; onDone: () => void }) {
  const tx = useTx();
  const [edit, setEdit] = useState(false);
  const [maxTrade, setMaxTrade] = useState(String(usd(v.maxTrade)));
  const [daily, setDaily] = useState(String(usd(v.dailyCap)));
  const [band, setBand] = useState(String(v.band / 100));

  const problem = (() => {
    const m = Number(maxTrade);
    const d = Number(daily);
    const b = Number(band);
    if (!(m >= 1)) return "Size per trade must be at least $1.";
    if (!(d >= m)) return "The daily budget must be at least the size per trade.";
    if (!(b >= 0.1 && b <= 5)) return "The price band must be between 0.1% and 5%.";
    return null;
  })();

  const save = async () => {
    if (problem) return;
    const ok = await tx.run(
      "Save limits",
      (w) =>
        w.writeContract({
          address: v.address,
          abi: vaultAbi,
          functionName: "setLimits",
          args: [
            {
              maxTrade: parseUnits(maxTrade || "0", USDG_DECIMALS),
              dailyCap: parseUnits(daily || "0", USDG_DECIMALS),
              maxSlippageBps: Math.round(Number(band) * 100),
            },
          ],
          chain: robinhood,
          account: w.account,
        }),
      "Limits saved",
    );
    if (ok) {
      setEdit(false);
      onDone();
    }
  };

  const toggleMarket = (m: Market, allowed: boolean) =>
    tx
      .run(
        allowed ? `Close ${m.symbol}` : `Allow ${m.symbol}`,
        (w) =>
          w.writeContract({
            address: v.address,
            abi: vaultAbi,
            functionName: "setMarket",
            args: [m.token, allowed ? 0 : m.fee],
            chain: robinhood,
            account: w.account,
          }),
        allowed ? `${m.symbol} closed to the agents` : `${m.symbol} open to the agents`,
      )
      .then((ok) => ok && onDone());

  const used = Math.max(0, usd(v.dailyCap) - usd(v.remaining));
  return (
    <div className="sheet p-6">
      <div className="flex items-center justify-between">
        <h2 className="display text-[24px]">Limits</h2>
        {isOwner && !edit ? (
          <button className="rounded-full bg-table px-3.5 py-1.5 text-[13.5px] font-semibold transition-colors hover:bg-rule" onClick={() => setEdit(true)}>
            Change
          </button>
        ) : null}
      </div>
      {edit ? (
        <div className="mt-5 grid gap-4">
          <label className="block text-[14px] font-semibold">
            Size per trade
            <div className="mt-2 font-normal">
              <Amount value={maxTrade} onChange={setMaxTrade} unit="USDG" label="Size per trade in USDG" />
            </div>
          </label>
          <label className="block text-[14px] font-semibold">
            Daily budget
            <div className="mt-2 font-normal">
              <Amount value={daily} onChange={setDaily} unit="USDG" label="Daily budget in USDG" />
            </div>
          </label>
          <div className="text-[14px] font-semibold">
            <div className="flex justify-between">
              Price band <span className="data">{Number(band).toFixed(1)}%</span>
            </div>
            <div className="mt-2 font-normal">
              <Range value={Number(band)} onChange={(x) => setBand(String(x))} min={0.1} max={5} step={0.1} label="Price band" format={(x) => `${x.toFixed(1)}%`} />
            </div>
          </div>
          <div className="mt-1 flex gap-3">
            <TxButton tx={tx} onClick={save} done="Saved" disabled={Boolean(problem)}>
              Save limits
            </TxButton>
            <button className="btn btn-line" onClick={() => setEdit(false)}>
              <Lbl>Cancel</Lbl>
            </button>
          </div>
          {problem ? <p className="text-[14px] text-ink-r">{problem}</p> : null}
        </div>
      ) : (
        <>
          <div className="mt-5 rounded-2xl bg-table p-4">
            <div className="flex items-baseline justify-between text-[13.5px]">
              <span className="font-semibold">Spent today</span>
              <span className="data">
                ${fmtUsd(used)} <span className="text-pencil">of ${fmtUsd(usd(v.dailyCap))}</span>
              </span>
            </div>
            <div className="mt-3">
              <Meter used={used} total={usd(v.dailyCap)} label="Daily budget spent" />
            </div>
            <BudgetReset />
          </div>
          <dl className="data mt-5 grid grid-cols-[1fr_auto] gap-y-2.5 text-[13.5px]">
            <dt className="text-graphite/65">Size per trade</dt>
            <dd className="text-right">${fmtUsd(usd(v.maxTrade))}</dd>
            <dt className="text-graphite/65">Price band</dt>
            <dd className="text-right">{(v.band / 100).toFixed(2)}%</dd>
            <dt className="text-graphite/65">Desk fee</dt>
            <dd className="text-right">{(v.feeBps / 100).toFixed(2)}%</dd>
          </dl>
        </>
      )}
      <div className="mt-6 border-t border-rule pt-4">
        <span className="label">Stocks open to the agents</span>
        <div className="mt-3 flex flex-wrap gap-1.5">
          {v.holdings.map((h) => (
            <button
              key={h.market.symbol}
              disabled={!isOwner || tx.busy}
              onClick={() => toggleMarket(h.market, h.allowed)}
              title={isOwner ? (h.allowed ? `Close ${h.market.symbol} to the agents` : `Allow ${h.market.symbol}`) : undefined}
              aria-pressed={h.allowed}
              className="pick data !px-3 !py-1.5 !text-[12px] disabled:cursor-default disabled:hover:translate-y-0"
            >
              {h.market.symbol}
            </button>
          ))}
        </div>
      </div>
      <TxError tx={tx} />
    </div>
  );
}

/**
 * Shows the vault on the public board at /vaults, or takes it off. Off by default; each change is
 * signed by the owner's wallet, so no one else can list a vault.
 */
function BoardToggle({ vault }: { vault: string }) {
  const sign = useSigner();
  const [listed, setListed] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    fetch(`/api/listing?vault=${vault}`)
      .then((r) => r.json())
      .then((d) => live && setListed(!!d.listed))
      .catch(() => live && setListed(false));
    return () => {
      live = false;
    };
  }, [vault]);
  if (listed === null) return null;
  const flip = async () => {
    setBusy(true);
    setErr(null);
    try {
      const on = !listed;
      const s = await sign(on ? "List vault" : "Unlist vault", vault, on ? LIST_DETAIL.on : LIST_DETAIL.off);
      const r = await fetch("/api/listing", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ vault, on, ...s }) });
      const d = await r.json();
      if (!r.ok) throw new Error(d.error || "That did not go through.");
      setListed(d.listed);
    } catch (e) {
      const m = e instanceof Error ? e.message : String(e);
      setErr(/reject|denied/i.test(m) ? "Signature declined." : m.split("\n")[0]);
    } finally {
      setBusy(false);
    }
  };
  return (
    <span className="flex items-center gap-2 text-[14px] text-mist">
      <button type="button" className="link" onClick={flip} disabled={busy} aria-busy={busy}>
        {busy ? "Sign in your wallet…" : listed ? "Take off the board" : "Show on the board"}
      </button>
      {listed ? (
        <a className="link text-white/80" href="/vaults">
          (listed)
        </a>
      ) : null}
      {err ? <span className="text-[13px] text-l-r">{err}</span> : null}
    </span>
  );
}

/** A public link to this vault's share page, and a ready post for X with its card. */
function ShareVault({ address }: { address: string }) {
  const [copied, setCopied] = useState(false);
  const url = typeof window === "undefined" ? `/v/${address}` : `${window.location.origin}/v/${address}`;
  const post = `https://x.com/intent/post?text=${encodeURIComponent("My BARYON vault on Robinhood Chain. Three agents trade it inside my limits; only I can withdraw.")}&url=${encodeURIComponent(url)}`;
  return (
    <span className="flex items-center gap-x-4">
      <button
        type="button"
        className="link text-[14px] text-mist"
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(url);
            setCopied(true);
            window.setTimeout(() => setCopied(false), 1800);
          } catch {
            window.open(`/v/${address}`, "_blank", "noreferrer");
          }
        }}
      >
        <span aria-live="polite">{copied ? "Link copied" : "Copy share link"}</span>
      </button>
      <a className="link text-[14px] text-mist" href={post} target="_blank" rel="noreferrer">
        Post on X
      </a>
    </span>
  );
}
