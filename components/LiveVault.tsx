"use client";

import { Allocation } from "./app/ui";
import { useQuotes } from "./quotes";
import { Roll } from "./Roll";
import { LiveDot, Price } from "./Tape";
import { worth } from "@/lib/quotes";

type Held = { name: string; units: number; usd: number };
const money = (n: number) => `$${n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const units = (n: number) => n.toLocaleString("en-US", { maximumFractionDigits: 4 });

/** What the vault is worth, moving with the pools. */
export function LiveTotal({ holdings }: { holdings: Held[] }) {
  const { quotes } = useQuotes();
  return <Roll text={money(holdings.reduce((s, h) => s + worth(h, quotes), 0))} />;
}

/** The vault's holdings at live prices. */
export function LiveHoldings({ holdings }: { holdings: Held[] }) {
  const { quotes, live } = useQuotes();
  const rows = holdings.map((h) => ({ ...h, usd: worth(h, quotes) }));
  return (
    <>
      <div className="px-6 pb-5 pt-6 sm:px-8">
        <h2 id="held" className="display text-[24px]">
          Holdings
        </h2>
        <p className="mt-1 flex items-center gap-2.5 text-[14px] text-graphite/65">
          <LiveDot on={live} />
          At live pool prices, read from chain.
        </p>
        <div className="mt-4">
          <Allocation parts={rows.map((h) => ({ name: h.name, value: h.usd }))} />
        </div>
      </div>
      <table className="w-full text-left">
        <thead>
          <tr className="label border-t border-rule">
            <th className="px-6 py-3 font-normal sm:px-8">Asset</th>
            <th className="px-6 py-3 text-right font-normal sm:px-8">Amount</th>
            <th className="px-6 py-3 text-right font-normal sm:px-8">Value</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((h) => (
            <tr key={h.name} className="border-t border-rule/70">
              <td className="px-6 py-3.5 font-semibold sm:px-8">{h.name}</td>
              <td className="data px-6 py-3.5 text-right sm:px-8">{units(h.units)}</td>
              <td className="data px-6 py-3.5 text-right sm:px-8">
                <Price value={h.usd} format={money} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </>
  );
}
