"use client";

import { useEffect, useState } from "react";
import type { Address } from "viem";

export type Fill = {
  id: string;
  order_id: string | null;
  agent: "trader" | "saver" | "researcher";
  tx: string | null;
  at: string;
  symbol: string;
  side: "buy" | "sell";
  units: number;
  usd: number;
  fee: number;
  price: number;
};

/** The vault's agent fills, oldest first. `tick` re-reads them, e.g. after the desk trades. */
export function useFills(vault: Address, tick = 0) {
  const [fills, setFills] = useState<Fill[] | null>(null);
  useEffect(() => {
    let live = true;
    fetch(`/api/fills?vault=${vault}`)
      .then((r) => r.json())
      .then((d) => live && setFills(d.fills ?? []))
      .catch(() => live && setFills((f) => f ?? []));
    return () => {
      live = false;
    };
  }, [vault, tick]);
  return fills;
}

export type Basis = { units: number; cost: number };

/**
 * Average cost of the shares the agents bought, per stock. Sales take shares out at the average
 * cost. The cost includes the desk fee, so a gain shown against it is a gain after fees.
 */
export function costBasis(fills: Fill[]) {
  const out = new Map<string, Basis>();
  for (const f of fills) {
    const b = out.get(f.symbol) ?? { units: 0, cost: 0 };
    if (f.side === "buy") {
      b.units += f.units;
      b.cost += f.usd;
    } else if (b.units > 0) {
      const sold = Math.min(f.units, b.units);
      b.cost -= (b.cost / b.units) * sold;
      b.units -= sold;
    }
    out.set(f.symbol, b);
  }
  return out;
}

/** Gain or loss on the part of a holding the agents bought, at today's price. */
export function gain(b: Basis | undefined, held: number, price: number | null) {
  if (!b || b.units <= 0 || held <= 0 || price === null) return null;
  const units = Math.min(held, b.units);
  const avg = b.cost / b.units;
  const cost = units * avg;
  const usd = units * price - cost;
  return { usd, pct: cost > 0 ? (usd / cost) * 100 : 0, avg, units, partial: held > b.units * 1.000001 };
}

export const signed = (n: number, digits = 2) => `${n >= 0 ? "+" : "−"}$${Math.abs(n).toLocaleString("en-US", { minimumFractionDigits: digits, maximumFractionDigits: digits })}`;

export type OrderResult =
  | { side: "buy"; units: number; spent: number; worth: number; usd: number; pct: number }
  | { side: "sell"; units: number; received: number; worth: number; usd: number; pct: number };

/**
 * What one order's fills come to at today's price. For buys: what the shares it bought are
 * worth now against what it paid (fee included). For sales: what it received against what
 * those shares would be worth now, so a positive number means selling came out ahead.
 */
export function orderResult(fills: Fill[], price: number | null): OrderResult | null {
  if (!fills.length || !price || price <= 0) return null;
  const side = fills[0].side;
  const mine = fills.filter((f) => f.side === side);
  const units = mine.reduce((s, f) => s + f.units, 0);
  const usdTotal = mine.reduce((s, f) => s + f.usd, 0);
  const worth = units * price;
  if (!units || !usdTotal) return null;
  if (side === "buy") return { side, units, spent: usdTotal, worth, usd: worth - usdTotal, pct: ((worth - usdTotal) / usdTotal) * 100 };
  return { side, units, received: usdTotal, worth, usd: usdTotal - worth, pct: ((usdTotal - worth) / worth) * 100 };
}
