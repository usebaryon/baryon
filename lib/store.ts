import "server-only";
import type { RunDay } from "./uptime";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { promises as fs } from "node:fs";
import path from "node:path";

// ------------------------------------------------------------------ shapes

export type Stance = "accumulate" | "hold" | "trim" | "watch";

export type Brief = {
  id: string; // UTC date, YYYY-MM-DD
  created_at: string;
  headline: string;
  summary: string;
  notes: { symbol: string; stance: Stance; reason: string }[];
  sources: { title: string; url: string }[];
};

export type Trigger =
  | { kind: "price_below"; value: number }
  | { kind: "price_above"; value: number }
  | { kind: "drop_from_avg"; value: number } // percent below the 24-hour average
  | { kind: "rise_from_avg"; value: number } // percent above the 24-hour average
  | { kind: "stance"; value: Stance } // when the Researcher's latest brief gives this stance
  | { kind: "below_cost"; value: number } // stop-loss: percent under the average price the agents paid
  | { kind: "above_cost"; value: number }; // take-profit: percent over it

export type Order = {
  id: string;
  vault: string; // lowercased address
  kind: "rule" | "dca" | "rebalance";
  text: string; // the owner's own words
  symbol: string; // "MIX" for a target allocation
  side: "buy" | "sell";
  amount_usd: number; // USDG to spend on a buy, or USDG worth of stock to sell
  trigger: Trigger | null; // rules only
  every_hours: number | null; // dca only
  cooldown_hours: number;
  next_at: string | null;
  last_fired_at: string | null;
  /** After a skip or a failed fill: not tried again before this time. Never counts as a fill. */
  retry_at?: string | null;
  /** A sale of every share the vault holds (still inside the size and daily limits), not a dollar amount. */
  sell_all?: boolean;
  /** Target allocation: percent per asset, USDG included, adding up to 100. */
  targets?: { symbol: string; pct: number }[] | null;
  /** Target allocation: how many percentage points an asset may drift before the Saver trades. */
  band_pct?: number | null;
  active: boolean;
  created_at: string;
};

/** A vault its owner chose to show on the public board. */
export type Listing = { vault: string; listed_at: string };

export type Agent = "researcher" | "trader" | "saver";

/** What one agent trade moved, read from the vault's Traded event in the transaction receipt. */
export type Fill = {
  symbol: string;
  side: "buy" | "sell";
  units: number; // shares bought or sold
  usd: number; // USDG paid for a buy (desk fee included), or USDG received for a sale (after the fee)
  fee: number; // the desk fee in USDG
  price: number; // pool price per share, fee left out
};

export type CouncilEntry = {
  id: string;
  vault: string | null; // null for notes every vault sees, like the daily brief
  agent: Agent;
  kind: "note" | "trade" | "skip" | "error";
  text: string;
  tx: string | null;
  at: string;
  order_id?: string | null; // the order a trade, skip or error belongs to
  fill?: Fill | null; // trades only
};

/** A Telegram chat that follows a vault. Made only after the vault owner signs the link code. */
export type TgLink = { chat_id: string; vault: string; linked_at: string };
/** A one-time code a chat asks for with /link; the owner signs it in the app within 15 minutes. */
export type TgCode = { code: string; chat_id: string; created_at: string };
/** A chat that gets the Researcher's brief each weekday. */
export type TgSub = { chat_id: string; created_at: string };

/** One cron run, kept so the status page can say when the desk and the Researcher last worked. */
export type Run = { id: string; kind: "desk" | "research"; at: string; ms: number; ok: boolean; report: { [k: string]: number | string | null } };

/** A price alert, set by a Telegram chat with /alert or by a vault owner in the app (chat_id "vault:0x…"). It fires once, then switches itself off. Never trades. */
export type PriceAlert = {
  id: string;
  chat_id: string;
  symbol: string;
  kind: "below" | "above" | "drop" | "rise"; // price under/over a level, or percent under/over the 24-hour average
  value: number;
  created_at: string;
  fired_at: string | null;
  active: boolean;
};

/** A device that gets a vault's trades and price alerts. Added only after the vault owner signs. */
export type PushSub = { endpoint: string; vault: string; p256dh: string; auth: string; created_at: string };

/** The vault's value at one moment, written by the desk. The value chart is drawn from these. */
export type Snapshot = { vault: string; at: string; usd: number };

type Db = {
  briefs: Brief[];
  orders: Order[];
  council: CouncilEntry[];
  tg_links?: TgLink[];
  tg_codes?: TgCode[];
  tg_subs?: TgSub[];
  snapshots?: Snapshot[];
  used_sigs?: { sig: string; at: string }[];
  listings?: Listing[];
  rate_hits?: { key: string; at: string }[];
  runs?: Run[];
  run_days?: RunDay[];
  alerts?: PriceAlert[];
  push_subs?: PushSub[];
};

// ------------------------------------------------------------------ backend choice

const supa: SupabaseClient | null =
  process.env.SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY
    ? createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, {
        auth: { persistSession: false },
      })
    : null;

export const storeKind = supa ? "supabase" : "local";

// Local fallback for development: one JSON file, kept in memory between calls.
// (turbopackIgnore: the file is runtime data, not something to bundle with the server.)
const FILE = process.env.BARYON_STORE_FILE || path.join(process.cwd(), ".data", "store.json");
let mem: Db | null = null;

// The server keeps more than one copy of this module (route handlers and pages load it apart),
// so a copy re-reads the file whenever another one has written it since.
let memAt = 0;

async function load(): Promise<Db> {
  const at = await fs
    .stat(/*turbopackIgnore: true*/ FILE)
    .then((x) => x.mtimeMs)
    .catch(() => 0);
  if (mem && at <= memAt) return mem;
  try {
    mem = JSON.parse(await fs.readFile(/*turbopackIgnore: true*/ FILE, "utf8")) as Db;
    memAt = at;
  } catch {
    mem ??= { briefs: [], orders: [], council: [] };
  }
  return mem;
}

async function save() {
  if (!mem) return;
  try {
    await fs.mkdir(/*turbopackIgnore: true*/ path.dirname(FILE), { recursive: true });
    await fs.writeFile(/*turbopackIgnore: true*/ FILE, JSON.stringify(mem, null, 1));
    memAt = (await fs.stat(/*turbopackIgnore: true*/ FILE)).mtimeMs;
  } catch {
    // read-only filesystem: keep it in memory only
  }
}

function must<T>(r: { data: T | null; error: { message: string } | null }): T {
  if (r.error) throw new Error(`store: ${r.error.message}`);
  return r.data as T;
}

/** Reads every row of a query: Supabase hands back at most 1,000 at a time, and silently. */
async function every<T>(page: (from: number, to: number) => PromiseLike<{ data: unknown; error: { message: string } | null }>): Promise<T[]> {
  const out: T[] = [];
  for (let from = 0; ; from += 1000) {
    const rows = must(await page(from, from + 999)) as T[];
    out.push(...rows);
    if (rows.length < 1000) return out;
  }
}

export const newId = () => crypto.randomUUID();

// ------------------------------------------------------------------ briefs

export async function latestBrief(): Promise<Brief | null> {
  if (supa) {
    const rows = must(await supa.from("briefs").select("*").order("id", { ascending: false }).limit(1));
    return (rows as Brief[])[0] ?? null;
  }
  const db = await load();
  return [...db.briefs].sort((a, b) => b.id.localeCompare(a.id))[0] ?? null;
}

export async function listBriefs(limit = 14): Promise<Brief[]> {
  if (supa) {
    return must(await supa.from("briefs").select("*").order("id", { ascending: false }).limit(limit)) as Brief[];
  }
  const db = await load();
  return [...db.briefs].sort((a, b) => b.id.localeCompare(a.id)).slice(0, limit);
}

/** The brief for one UTC day (YYYY-MM-DD), with the days on either side of it that have one. */
export async function briefByDay(id: string): Promise<{ brief: Brief; prev: string | null; next: string | null } | null> {
  if (supa) {
    const [one, before, after] = await Promise.all([
      supa.from("briefs").select("*").eq("id", id).limit(1),
      supa.from("briefs").select("id").lt("id", id).order("id", { ascending: false }).limit(1),
      supa.from("briefs").select("id").gt("id", id).order("id", { ascending: true }).limit(1),
    ]);
    const brief = (must(one) as Brief[])[0];
    if (!brief) return null;
    return { brief, prev: (must(before) as { id: string }[])[0]?.id ?? null, next: (must(after) as { id: string }[])[0]?.id ?? null };
  }
  const all = [...(await load()).briefs].sort((a, b) => a.id.localeCompare(b.id));
  const i = all.findIndex((b) => b.id === id);
  return i < 0 ? null : { brief: all[i], prev: all[i - 1]?.id ?? null, next: all[i + 1]?.id ?? null };
}

/** The days that have a brief, newest first. */
export async function briefDays(limit = 1000): Promise<string[]> {
  if (supa) return (must(await supa.from("briefs").select("id").order("id", { ascending: false }).limit(limit)) as { id: string }[]).map((x) => x.id);
  return (await load()).briefs
    .map((b) => b.id)
    .sort((a, b) => b.localeCompare(a))
    .slice(0, limit);
}

export async function saveBrief(b: Brief) {
  if (supa) {
    must(await supa.from("briefs").upsert(b));
    return;
  }
  const db = await load();
  db.briefs = db.briefs.filter((x) => x.id !== b.id).concat(b);
  await save();
}

// ------------------------------------------------------------------ orders

export async function listOrders(vault?: string): Promise<Order[]> {
  if (supa) {
    let q = supa.from("orders").select("*").order("created_at", { ascending: false });
    if (vault) q = q.eq("vault", vault.toLowerCase());
    return must(await q) as Order[];
  }
  const db = await load();
  return db.orders
    .filter((o) => !vault || o.vault === vault.toLowerCase())
    .sort((a, b) => b.created_at.localeCompare(a.created_at));
}

/** Every order the desk should look at, across all vaults. */
export async function listActiveOrders(): Promise<Order[]> {
  if (supa) return every<Order>((a, b) => supa.from("orders").select("*").eq("active", true).order("created_at", { ascending: false }).order("id").range(a, b));
  return (await listOrders()).filter((o) => o.active);
}

/** Changes only an order's timing. The desk uses this, so an owner's pause or edit during a run is never overwritten. */
export async function patchOrder(id: string, patch: Partial<Pick<Order, "last_fired_at" | "next_at" | "retry_at">>) {
  if (supa) {
    must(await supa.from("orders").update(patch).eq("id", id));
    return;
  }
  const db = await load();
  db.orders = db.orders.map((o) => (o.id === id ? { ...o, ...patch } : o));
  await save();
}

export async function saveOrder(o: Order) {
  if (supa) {
    must(await supa.from("orders").upsert(o));
    return;
  }
  const db = await load();
  db.orders = db.orders.filter((x) => x.id !== o.id).concat(o);
  await save();
}

export async function getOrder(id: string): Promise<Order | null> {
  if (supa) {
    const rows = must(await supa.from("orders").select("*").eq("id", id).limit(1)) as Order[];
    return rows[0] ?? null;
  }
  return (await load()).orders.find((o) => o.id === id) ?? null;
}

// ------------------------------------------------------------------ council

export async function addCouncil(e: Omit<CouncilEntry, "id" | "at"> & { at?: string }) {
  const entry: CouncilEntry = { id: newId(), at: e.at ?? new Date().toISOString(), ...e };
  if (supa) {
    must(await supa.from("council").insert(entry));
    return entry;
  }
  const db = await load();
  db.council.push(entry);
  if (db.council.length > 2000) db.council = db.council.slice(-2000);
  await save();
  return entry;
}

export async function listCouncil(vault?: string, limit = 60): Promise<CouncilEntry[]> {
  if (supa) {
    let q = supa.from("council").select("*").order("at", { ascending: false }).limit(limit);
    q = vault ? q.or(`vault.eq.${vault.toLowerCase()},vault.is.null`) : q.is("vault", null);
    return must(await q) as CouncilEntry[];
  }
  const db = await load();
  return db.council
    .filter((c) => c.vault === null || (vault && c.vault === vault.toLowerCase()))
    .sort((a, b) => b.at.localeCompare(a.at))
    .slice(0, limit);
}

/** Every trade the desk made for one vault, oldest first. Feeds order history and cost basis. */
export async function listFills(vault: string): Promise<CouncilEntry[]> {
  const v = vault.toLowerCase();
  if (supa) return every<CouncilEntry>((a, b) => supa.from("council").select("*").eq("vault", v).eq("kind", "trade").not("fill", "is", null).order("at").order("id").range(a, b));
  const db = await load();
  return db.council.filter((c) => c.vault === v && c.kind === "trade" && c.fill).sort((a, b) => a.at.localeCompare(b.at));
}

// ------------------------------------------------------------------ telegram

export async function saveTgCode(c: TgCode) {
  if (supa) {
    must(await supa.from("tg_codes").upsert(c));
    return;
  }
  const db = await load();
  const cutoff = Date.now() - 3_600_000;
  db.tg_codes = (db.tg_codes ?? []).filter((x) => x.chat_id !== c.chat_id && Date.parse(x.created_at) > cutoff).concat(c);
  await save();
}

/** Returns the code's chat and deletes the code, if it exists and is under 15 minutes old. */
export async function takeTgCode(code: string): Promise<string | null> {
  let row: TgCode | undefined;
  if (supa) {
    row = (must(await supa.from("tg_codes").select("*").eq("code", code).limit(1)) as TgCode[])[0];
    if (row) must(await supa.from("tg_codes").delete().eq("code", code));
  } else {
    const db = await load();
    row = (db.tg_codes ?? []).find((x) => x.code === code);
    db.tg_codes = (db.tg_codes ?? []).filter((x) => x.code !== code);
    await save();
  }
  if (!row || Date.now() - Date.parse(row.created_at) > 15 * 60_000) return null;
  return row.chat_id;
}

export async function linkTg(chat_id: string, vault: string) {
  const l: TgLink = { chat_id, vault: vault.toLowerCase(), linked_at: new Date().toISOString() };
  if (supa) {
    must(await supa.from("tg_links").upsert(l));
    return;
  }
  const db = await load();
  db.tg_links = (db.tg_links ?? []).filter((x) => !(x.chat_id === chat_id && x.vault === l.vault)).concat(l);
  await save();
}

export async function unlinkTg(chat_id: string, vault?: string) {
  if (supa) {
    let q = supa.from("tg_links").delete().eq("chat_id", chat_id);
    if (vault) q = q.eq("vault", vault.toLowerCase());
    must(await q);
    return;
  }
  const db = await load();
  db.tg_links = (db.tg_links ?? []).filter((x) => !(x.chat_id === chat_id && (!vault || x.vault === vault.toLowerCase())));
  await save();
}

export async function tgVaults(chat_id: string): Promise<string[]> {
  if (supa) return (must(await supa.from("tg_links").select("vault").eq("chat_id", chat_id)) as { vault: string }[]).map((r) => r.vault);
  return ((await load()).tg_links ?? []).filter((x) => x.chat_id === chat_id).map((x) => x.vault);
}

export async function tgChats(vault: string): Promise<string[]> {
  if (supa) return (must(await supa.from("tg_links").select("chat_id").eq("vault", vault.toLowerCase())) as { chat_id: string }[]).map((r) => r.chat_id);
  return ((await load()).tg_links ?? []).filter((x) => x.vault === vault.toLowerCase()).map((x) => x.chat_id);
}

export async function setTgSub(chat_id: string, on: boolean) {
  if (supa) {
    if (on) must(await supa.from("tg_subs").upsert({ chat_id, created_at: new Date().toISOString() }));
    else must(await supa.from("tg_subs").delete().eq("chat_id", chat_id));
    return;
  }
  const db = await load();
  db.tg_subs = (db.tg_subs ?? []).filter((x) => x.chat_id !== chat_id);
  if (on) db.tg_subs.push({ chat_id, created_at: new Date().toISOString() });
  await save();
}

export async function tgSubs(): Promise<string[]> {
  if (supa) return (await every<{ chat_id: string }>((a, b) => supa.from("tg_subs").select("chat_id").order("chat_id").range(a, b))).map((r) => r.chat_id);
  return ((await load()).tg_subs ?? []).map((x) => x.chat_id);
}

export async function isTgSub(chat_id: string) {
  if (supa) return (must(await supa.from("tg_subs").select("chat_id").eq("chat_id", chat_id).limit(1)) as unknown[]).length > 0;
  return (await tgSubs()).includes(chat_id);
}

// ------------------------------------------------------------------ value history

export async function addSnapshot(x: Snapshot) {
  if (supa) {
    must(await supa.from("snapshots").upsert(x));
    return;
  }
  const db = await load();
  db.snapshots = (db.snapshots ?? []).concat(x).slice(-20_000);
  await save();
}

export async function lastSnapshot(vault: string): Promise<Snapshot | null> {
  const v = vault.toLowerCase();
  if (supa) {
    const rows = must(await supa.from("snapshots").select("*").eq("vault", v).order("at", { ascending: false }).limit(1)) as Snapshot[];
    return rows[0] ?? null;
  }
  const db = await load();
  return (db.snapshots ?? []).filter((x) => x.vault === v).sort((a, b) => b.at.localeCompare(a.at))[0] ?? null;
}

/** Snapshots for one vault since `since`, oldest first. */
export async function listSnapshots(vault: string, since: string): Promise<Snapshot[]> {
  const v = vault.toLowerCase();
  if (supa) {
    return every<Snapshot>((a, b) => supa.from("snapshots").select("*").eq("vault", v).gte("at", since).order("at").range(a, b));
  }
  const db = await load();
  return (db.snapshots ?? []).filter((x) => x.vault === v && x.at >= since).sort((a, b) => a.at.localeCompare(b.at));
}

// ------------------------------------------------------------------ abuse guards

/**
 * Marks a signature as spent. Returns false if it was already used, so a signed request
 * cannot be sent a second time within its ten-minute window.
 */
export async function spendSignature(sig: string): Promise<boolean> {
  const key = sig.toLowerCase();
  const at = new Date().toISOString();
  if (supa) {
    const r = await supa.from("used_sigs").insert({ sig: key, at });
    if (r.error) {
      if (r.error.code === "23505") return false;
      throw new Error(`store: ${r.error.message}`);
    }
    return true;
  }
  const db = await load();
  const list = db.used_sigs ?? [];
  if (list.some((x) => x.sig === key)) return false;
  const cutoff = new Date(Date.now() - 86_400_000).toISOString();
  db.used_sigs = list.filter((x) => x.at > cutoff).concat({ sig: key, at });
  await save();
  return true;
}

/** Takes a named lock, or says it is held. One older than `staleMs` was left by a run that died, and is taken over. */
export async function takeLock(name: string, staleMs: number): Promise<boolean> {
  const sig = `lock:${name}`;
  const stale = new Date(Date.now() - staleMs).toISOString();
  if (supa) must(await supa.from("used_sigs").delete().eq("sig", sig).lt("at", stale));
  else {
    const db = await load();
    db.used_sigs = (db.used_sigs ?? []).filter((x) => x.sig !== sig || x.at >= stale);
  }
  return spendSignature(sig);
}

export async function releaseLock(name: string) {
  const sig = `lock:${name}`;
  if (supa) {
    must(await supa.from("used_sigs").delete().eq("sig", sig));
    return;
  }
  const db = await load();
  db.used_sigs = (db.used_sigs ?? []).filter((x) => x.sig !== sig);
  await save();
}

/** Counts one hit for `key` and says how many there were in the last `windowMs`, this one included. */
export async function countHit(key: string, windowMs: number): Promise<number> {
  const now = Date.now();
  const since = new Date(now - windowMs).toISOString();
  if (supa) {
    must(await supa.from("rate_hits").insert({ key, at: new Date(now).toISOString() }));
    const r = await supa.from("rate_hits").select("*", { count: "exact", head: true }).eq("key", key).gte("at", since);
    if (r.error) throw new Error(`store: ${r.error.message}`);
    return r.count ?? 0;
  }
  const db = await load();
  db.rate_hits = (db.rate_hits ?? []).filter((x) => x.at >= new Date(now - 86_400_000).toISOString()).concat({ key, at: new Date(now).toISOString() });
  return db.rate_hits.filter((x) => x.key === key && x.at >= since).length;
}

/** Drops spent signatures and rate hits older than a day. Run by the desk cron. */
export async function pruneGuards() {
  const cutoff = new Date(Date.now() - 86_400_000).toISOString();
  const monthAgo = new Date(Date.now() - 30 * 86_400_000).toISOString(); // run history and spent alerts
  if (supa) {
    await supa.from("used_sigs").delete().lt("at", cutoff);
    await supa.from("rate_hits").delete().lt("at", cutoff);
    await supa.from("runs").delete().lt("at", monthAgo);
    await supa.from("alerts").delete().eq("active", false).lt("created_at", monthAgo);
    return;
  }
  const db = await load();
  db.used_sigs = (db.used_sigs ?? []).filter((x) => x.at >= cutoff);
  db.rate_hits = (db.rate_hits ?? []).filter((x) => x.at >= cutoff);
  db.runs = (db.runs ?? []).filter((x) => x.at >= monthAgo);
  db.alerts = (db.alerts ?? []).filter((x) => x.active || x.created_at >= monthAgo);
  await save();
}

// ------------------------------------------------------------------ public board

/** Vaults their owners chose to show on the board, newest first. */
export async function listListings(): Promise<Listing[]> {
  if (supa) return must(await supa.from("listings").select("*").order("listed_at", { ascending: false }).limit(500)) as Listing[];
  const db = await load();
  return [...(db.listings ?? [])].sort((a, b) => b.listed_at.localeCompare(a.listed_at));
}

export async function isListed(vault: string) {
  const v = vault.toLowerCase();
  if (supa) return (must(await supa.from("listings").select("vault").eq("vault", v).limit(1)) as unknown[]).length > 0;
  const db = await load();
  return (db.listings ?? []).some((x) => x.vault === v);
}

/** Shows or hides a vault on the board. Only called after the owner signs. */
export async function setListed(vault: string, on: boolean) {
  const v = vault.toLowerCase();
  if (supa) {
    if (on) must(await supa.from("listings").upsert({ vault: v, listed_at: new Date().toISOString() }));
    else must(await supa.from("listings").delete().eq("vault", v));
    return;
  }
  const db = await load();
  const rest = (db.listings ?? []).filter((x) => x.vault !== v);
  db.listings = on ? rest.concat({ vault: v, listed_at: new Date().toISOString() }) : rest;
  await save();
}

// ------------------------------------------------------------------ cron runs

/** Records a run. `day` is the UTC day it counts toward, when that is not the day it started. */
export async function addRun(r: Run, day = r.at.slice(0, 10)) {
  const id = `${r.kind}:${day}`;
  const add = (d: RunDay | undefined): RunDay => ({
    id,
    kind: r.kind,
    day,
    runs: (d?.runs ?? 0) + 1,
    ok: (d?.ok ?? 0) + (r.ok ? 1 : 0),
    filled: (d?.filled ?? 0) + Number(r.report.filled ?? 0),
    first_at: d?.first_at ?? r.at,
  });
  if (supa) {
    must(await supa.from("runs").insert(r));
    const had = (must(await supa.from("run_days").select("*").eq("id", id).limit(1)) as RunDay[])[0];
    must(await supa.from("run_days").upsert(add(had)));
    return;
  }
  const db = await load();
  db.runs = [...(db.runs ?? []), r].slice(-300);
  const days = db.run_days ?? [];
  db.run_days = [...days.filter((d) => d.id !== id), add(days.find((d) => d.id === id))].slice(-120);
  await save();
}

/** Per-day totals for the last `limit` days that had a run: the 30-day history is drawn from these. */
export async function listRunDays(kind: Run["kind"], limit = 60): Promise<RunDay[]> {
  if (supa) return must(await supa.from("run_days").select("*").eq("kind", kind).order("day", { ascending: false }).limit(limit)) as RunDay[];
  return ((await load()).run_days ?? [])
    .filter((d) => d.kind === kind)
    .sort((a, b) => b.day.localeCompare(a.day))
    .slice(0, limit);
}

/** The latest runs of one kind, newest first. */
export async function listRuns(kind: Run["kind"], limit = 24): Promise<Run[]> {
  if (supa) return must(await supa.from("runs").select("*").eq("kind", kind).order("at", { ascending: false }).limit(limit)) as Run[];
  const db = await load();
  return (db.runs ?? [])
    .filter((r) => r.kind === kind)
    .sort((a, b) => b.at.localeCompare(a.at))
    .slice(0, limit);
}

// ------------------------------------------------------------------ price alerts

export async function saveAlert(a: PriceAlert) {
  if (supa) {
    must(await supa.from("alerts").upsert(a));
    return;
  }
  const db = await load();
  db.alerts = [...(db.alerts ?? []).filter((x) => x.id !== a.id), a];
  await save();
}

/** A chat's alerts (active first, newest first), or every active alert when no chat is given. */
export async function listAlerts(chat_id?: string): Promise<PriceAlert[]> {
  if (supa) {
    if (!chat_id) return every<PriceAlert>((a, b) => supa.from("alerts").select("*").eq("active", true).order("created_at").order("id").range(a, b));
    return must(await supa.from("alerts").select("*").eq("chat_id", chat_id).order("active", { ascending: false }).order("created_at", { ascending: false }).limit(200)) as PriceAlert[];
  }
  const db = await load();
  return (db.alerts ?? [])
    .filter((a) => (chat_id ? a.chat_id === chat_id : a.active))
    .sort((a, b) => Number(b.active) - Number(a.active) || b.created_at.localeCompare(a.created_at));
}

export async function deleteAlerts(chat_id: string, ids?: string[]) {
  if (supa) {
    let q = supa.from("alerts").delete().eq("chat_id", chat_id);
    if (ids) q = q.in("id", ids);
    must(await q);
    return;
  }
  const db = await load();
  db.alerts = (db.alerts ?? []).filter((a) => a.chat_id !== chat_id || (ids ? !ids.includes(a.id) : false));
  await save();
}

// ------------------------------------------------------------------ phone notifications

export async function savePushSub(s: PushSub) {
  if (supa) {
    must(await supa.from("push_subs").upsert(s));
    return;
  }
  const db = await load();
  db.push_subs = [...(db.push_subs ?? []).filter((x) => x.endpoint !== s.endpoint || x.vault !== s.vault), s];
  await save();
}

export async function listPushSubs(vault: string): Promise<PushSub[]> {
  const v = vault.toLowerCase();
  if (supa) return must(await supa.from("push_subs").select("*").eq("vault", v).limit(50)) as PushSub[];
  return ((await load()).push_subs ?? []).filter((x) => x.vault === v);
}

/** Forgets a device: for one vault, or everywhere when its push address is gone. */
export async function deletePushSub(endpoint: string, vault?: string) {
  const v = vault?.toLowerCase();
  if (supa) {
    let q = supa.from("push_subs").delete().eq("endpoint", endpoint);
    if (v) q = q.eq("vault", v);
    must(await q);
    return;
  }
  const db = await load();
  db.push_subs = (db.push_subs ?? []).filter((x) => x.endpoint !== endpoint || (v ? x.vault !== v : false));
  await save();
}
