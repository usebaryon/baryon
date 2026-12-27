/**
 * End-to-end check of the whole desk on a local fork of Robinhood Chain, in one command:
 *   npm run test:fork
 * It forks mainnet with anvil, deploys the factory, opens and funds a vault, signs orders as
 * the owner, runs the desk, and checks fills, edits, history and the API's refusals.
 * Everything runs beside the normal dev server (own port, own build folder, own data file)
 * and is removed at the end. Needs Foundry (anvil, forge) in ~/.foundry/bin.
 */
import { spawn, spawnSync, type ChildProcess } from "node:child_process";
import { existsSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { createPublicClient, createWalletClient, defineChain, erc20Abi, getAddress, http, parseUnits, type Address } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { factoryAbi } from "../lib/abi";
import { MARKETS } from "../lib/markets";
import { LIST_DETAIL, ownerMessage } from "../lib/message";
import { newDemo } from "../lib/demo";
import { practiceDetail } from "../lib/practice";
import { presetDetail, presets } from "../lib/presets";
import { deviceDetail } from "../lib/push-shared";

const ROOT = path.resolve(import.meta.dirname, "..");
const BIN = path.join(os.homedir(), ".foundry", "bin");
const FORK_URL = process.env.FORK_URL || "https://robinhood.drpc.org";
const RPC = "http://127.0.0.1:8547";
const APP = "http://localhost:3243";
const SECRET = "fork-e2e";
const DIST = ".next-e2e";
const STORE = path.join(os.tmpdir(), `baryon-e2e-${process.pid}.json`);

// anvil's public test accounts: admin, executor, treasury, owner
const ADMIN_KEY = "0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80";
const EXECUTOR_KEY = "0x59c6995e998f97a5a0044966f0945389dc9e86dae88c7a8412f4603b6b78690d";
const TREASURY: Address = "0x3C44CdDdB6a900fa2b585dd299e03d12FA4293BC";
const owner = privateKeyToAccount("0x7c852118294e51e653712a81e05800f419141751be58f6c88f04ef6c2fc0c27d");
const USDG: Address = "0x5fc5360D0400a0Fd4f2af552ADD042D716F1d168";
const NVDA = MARKETS.find((m) => m.symbol === "NVDA")!;

const chain = defineChain({ id: 4663, name: "Robinhood fork", nativeCurrency: { name: "Ether", symbol: "ETH", decimals: 18 }, rpcUrls: { default: { http: [RPC] } } });
const pub = createPublicClient({ chain, transport: http(RPC), pollingInterval: 200 });
const wallet = createWalletClient({ chain, transport: http(RPC), account: owner });

const procs: ChildProcess[] = [];
const t0 = Date.now();
let failed = 0;
let passed = 0;
const check = (name: string, ok: boolean, info?: unknown) => {
  if (ok) passed++;
  else failed++;
  console.log(`${ok ? "  ok  " : "  FAIL"} ${name}${!ok && info !== undefined ? `  ->  ${typeof info === "string" ? info : JSON.stringify(info)}` : ""}`);
};
const step = (s: string) => console.log(`\n${s}  (${Math.round((Date.now() - t0) / 1000)}s)`);
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

function start(cmd: string, args: string[], env: Record<string, string> = {}) {
  const p = spawn(cmd, args, { cwd: ROOT, env: { ...process.env, ...env }, stdio: ["ignore", "pipe", "pipe"], shell: false });
  let log = "";
  p.stdout!.on("data", (d) => (log = (log + d).slice(-4000)));
  p.stderr!.on("data", (d) => (log = (log + d).slice(-4000)));
  procs.push(p);
  return { p, log: () => log };
}

function stopAll() {
  for (const p of procs) {
    if (p.exitCode !== null || !p.pid) continue;
    if (process.platform === "win32") spawnSync("taskkill", ["/pid", String(p.pid), "/T", "/F"], { stdio: "ignore" });
    else p.kill("SIGTERM");
  }
}

async function until<T>(what: string, fn: () => Promise<T | null | undefined | false>, ms: number) {
  const end = Date.now() + ms;
  for (;;) {
    try {
      const v = await fn();
      if (v) return v;
    } catch {
      /* not up yet */
    }
    if (Date.now() > end) throw new Error(`Timed out waiting for ${what}`);
    await sleep(1000);
  }
}

async function rpc(method: string, params: unknown[]) {
  const r = await fetch(RPC, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }) });
  const d = await r.json();
  if (d.error) throw new Error(`${method}: ${d.error.message}`);
  return d.result;
}

async function api(pathname: string, init?: { method?: string; body?: unknown; auth?: boolean }) {
  const r = await fetch(APP + pathname, {
    method: init?.method ?? (init?.body ? "POST" : "GET"),
    headers: { "content-type": "application/json", ...(init?.auth ? { authorization: `Bearer ${SECRET}` } : {}) },
    body: init?.body ? JSON.stringify(init.body) : undefined,
  });
  return { status: r.status, data: await r.json().catch(() => null) };
}

async function signed(action: string, vault: Address, detail: string) {
  const issuedAt = new Date().toISOString();
  const signature = await owner.signMessage({ message: ownerMessage(action, vault, detail, issuedAt) });
  return { issuedAt, signature };
}

/**
 * next dev points tsconfig.json and next-env.d.ts at its build folder. Undo that, also for a run
 * that was killed before it could clean up, so the project's own config never keeps the test's paths.
 */
function heal() {
  const ts = path.join(ROOT, "tsconfig.json");
  const cfg = JSON.parse(readFileSync(ts, "utf8"));
  if (Array.isArray(cfg.include) && cfg.include.some((x: string) => x.includes(DIST))) {
    cfg.include = cfg.include.filter((x: string) => !x.includes(DIST));
    writeFileSync(ts, JSON.stringify(cfg, null, 2) + "\n");
  }
  const env = path.join(ROOT, "next-env.d.ts");
  const text = readFileSync(env, "utf8");
  if (text.includes(`./${DIST}/`)) writeFileSync(env, text.split(`./${DIST}/`).join("./.next/"));
}

async function main() {
  heal();
  process.on("exit", () => {
    stopAll();
    heal();
    rmSync(STORE, { force: true });
    try {
      rmSync(path.join(ROOT, DIST), { recursive: true, force: true, maxRetries: 5, retryDelay: 300 });
    } catch {
      /* still locked by the stopping server; the next run clears it */
    }
  });

  step("Fork");
  start(path.join(BIN, "anvil"), ["--fork-url", FORK_URL, "--chain-id", "4663", "--port", "8547", "--silent"]);
  await until("anvil", async () => (await rpc("eth_chainId", [])) === "0x1237", 60_000);
  check("anvil forked Robinhood Chain", true);
  const nonce0 = await rpc("eth_getTransactionCount", [privateKeyToAccount(ADMIN_KEY).address, "latest"]);

  // the same script, with the same checks, that deploys to mainnet
  const deployWith = (args: string[], env: Record<string, string> = {}) =>
    spawnSync(process.execPath, ["--import", "./tests/hooks.mjs", "--disable-warning=MODULE_TYPELESS_PACKAGE_JSON", "scripts/deploy-contracts.ts", ...args], {
      cwd: ROOT,
      env: { ...process.env, ROBINHOOD_RPC_URL: RPC, DEPLOYER_PRIVATE_KEY: ADMIN_KEY, EXECUTOR_PRIVATE_KEY: EXECUTOR_KEY, EXECUTOR: "", ADMIN: "", TREASURY, FEE_BPS: "20", ...env },
      encoding: "utf8",
    });
  const unsafe = deployWith(["--yes"], { EXECUTOR_PRIVATE_KEY: ADMIN_KEY });
  check("the deploy refuses one wallet as both admin and executor", unsafe.status === 1 && /must be its own wallet/.test(unsafe.stderr), unsafe.stderr);
  const dry = deployWith([]);
  check("a dry run checks the chain and sends nothing", dry.status === 0 && /goes through in simulation/.test(dry.stdout) && (await rpc("eth_getTransactionCount", [privateKeyToAccount(ADMIN_KEY).address, "latest"])) === nonce0, dry.stdout.slice(-300) + dry.stderr.slice(-300));
  const deploy = deployWith(["--yes"]);
  const factory = deploy.stdout.match(/BaryonFactory:\s*(0x[0-9a-fA-F]{40})/)?.[1] as Address | undefined;
  check("factory deployed and read back with the mainnet script", deploy.status === 0 && Boolean(factory) && /are what was asked for/.test(deploy.stdout), deploy.stdout.slice(-300) + deploy.stderr.slice(-400));
  if (!factory) return;

  // USDG for the owner from the NVDA pool, gas for everyone
  for (const a of [NVDA.pool, owner.address]) await rpc("anvil_setBalance", [a, "0x56BC75E2D63100000"]);
  await rpc("anvil_impersonateAccount", [NVDA.pool]);
  const pool = createWalletClient({ chain, transport: http(RPC), account: NVDA.pool as Address });
  await pub.waitForTransactionReceipt({ hash: await pool.writeContract({ address: USDG, abi: erc20Abi, functionName: "transfer", args: [owner.address, parseUnits("2000", 6)] }) });

  step("App");
  rmSync(path.join(ROOT, DIST), { recursive: true, force: true });
  const app = start(process.execPath, [path.join(ROOT, "node_modules", "next", "dist", "bin", "next"), "dev", "--port", "3243"], {
    BARYON_DIST_DIR: DIST,
    BARYON_STORE_FILE: STORE,
    NEXT_PUBLIC_ROBINHOOD_RPC_URL: RPC,
    ROBINHOOD_RPC_URL: RPC,
    NEXT_PUBLIC_BARYON_FACTORY: factory,
    EXECUTOR_PRIVATE_KEY: EXECUTOR_KEY,
    CRON_SECRET: SECRET,
  });
  await until("the app", async () => (await fetch(`${APP}/api/quotes`)).ok, 180_000).catch((e) => {
    console.log(app.log());
    throw e;
  });
  check("app answers on the fork", true);

  step("Vault");
  const ms = MARKETS.filter((m) => ["NVDA", "SPY", "QQQ"].includes(m.symbol));
  const openTx = await wallet.writeContract({
    address: factory,
    abi: factoryAbi,
    functionName: "openVault",
    args: [{ maxTrade: parseUnits("100", 6), dailyCap: parseUnits("300", 6), maxSlippageBps: 100 }, ms.map((m) => m.token), ms.map((m) => m.fee), true],
  });
  await pub.waitForTransactionReceipt({ hash: openTx });
  const vault = getAddress(((await pub.readContract({ address: factory, abi: factoryAbi, functionName: "vaults", args: [owner.address] })) as Address[])[0]);
  check("vault opened through the factory", Boolean(vault));
  await pub.waitForTransactionReceipt({ hash: await wallet.writeContract({ address: USDG, abi: erc20Abi, functionName: "transfer", args: [vault, parseUnits("1000", 6)] }) });
  const usdgBefore = await pub.readContract({ address: USDG, abi: erc20Abi, functionName: "balanceOf", args: [vault] });
  check("1,000 USDG deposited", usdgBefore === parseUnits("1000", 6), String(usdgBefore));

  step("Orders");
  const add = async (text: string) => api("/api/orders", { body: { vault, text, ...(await signed("Add order", vault, text)) } });
  const nvda = await add("buy $60 of NVDA when it is under $10000");
  check("rule order accepted", nvda.status === 200, nvda.data);
  const spy = await add("buy $50 of SPY every week");
  check("scheduled order accepted", spy.status === 200, spy.data);
  const qqqText = "buy $40 of QQQ when it is under $1";
  const qqqSig = await signed("Add order", vault, qqqText);
  const qqq = await api("/api/orders", { body: { vault, text: qqqText, ...qqqSig } });
  check("waiting order accepted", qqq.status === 200, qqq.data);
  const replay = await api("/api/orders", { body: { vault, text: qqqText, ...qqqSig } });
  check("a used signature is refused", replay.status === 403 && /already used/.test(replay.data?.error), replay);
  const tampered = await api("/api/orders", { body: { vault, text: "buy $90 of QQQ when it is under $1", ...(await signed("Add order", vault, qqqText)) } });
  check("a signature over other text is refused", tampered.status === 403, tampered);
  const stranger = privateKeyToAccount(ADMIN_KEY);
  const at = new Date().toISOString();
  const foreign = await api("/api/orders", { body: { vault, text: qqqText, issuedAt: at, signature: await stranger.signMessage({ message: ownerMessage("Add order", vault, qqqText, at) }) } });
  check("someone else's signature is refused", foreign.status === 403, foreign);

  step("Desk");
  const unauth = await api("/api/cron/desk");
  check("the desk needs the cron secret", unauth.status === 401, unauth.status);
  // wait until every pool has been read once: a cold remote read on a public RPC can fail
  await until(
    "every pool price",
    async () => {
      const q = (await api("/api/quotes")).data?.quotes as { price: number }[] | undefined;
      return q && q.length > 0 && q.every((x) => x.price > 0);
    },
    90_000,
  );
  const run1 = await api("/api/cron/desk", { auth: true });
  check("desk filled the two due orders", run1.data?.filled === 2 && run1.data?.errors === 0, run1.data);

  const fills = (await api(`/api/fills?vault=${vault}`)).data?.fills ?? [];
  check("two fills recorded from the Traded event", fills.length === 2, fills);
  for (const f of fills) {
    const want = f.symbol === "NVDA" ? 60 : 50;
    check(`${f.symbol} fill: $${want} paid, 0.2% fee, shares and price set`, f.side === "buy" && Math.abs(f.usd - want) < 0.01 && Math.abs(f.fee - want * 0.002) < 0.001 && f.units > 0 && f.price > 0 && /^0x[0-9a-f]{64}$/.test(f.tx), f);
  }
  const usdgAfter = await pub.readContract({ address: USDG, abi: erc20Abi, functionName: "balanceOf", args: [vault] });
  check("vault paid $110 of USDG", usdgBefore - usdgAfter === parseUnits("110", 6), String(usdgBefore - usdgAfter));
  const nvdaHeld = await pub.readContract({ address: NVDA.token as Address, abi: erc20Abi, functionName: "balanceOf", args: [vault] });
  check("NVDA shares are in the vault", nvdaHeld > 0n, String(nvdaHeld));
  const treasuryUsdg = await pub.readContract({ address: USDG, abi: erc20Abi, functionName: "balanceOf", args: [TREASURY] });
  check("desk fee reached the treasury", treasuryUsdg >= parseUnits("0.22", 6), String(treasuryUsdg));

  step("Edit and remove");
  const id = qqq.data?.order?.id as string;
  const editText = "buy $40 of QQQ when it is under $5000";
  const edit = await api(`/api/orders/${id}`, { body: { action: "edit", text: editText, ...(await signed("edit order", vault, `${id}\n${editText}`)) } });
  check("order edited in place", edit.status === 200 && edit.data?.order?.id === id && edit.data?.order?.trigger?.value === 5000, edit.data);
  const swapText = "buy $40 of TSLA when it is under $5000";
  const swap = await api(`/api/orders/${id}`, { body: { action: "edit", text: swapText, ...(await signed("edit order", vault, `${id}\n${swapText}`)) } });
  check("an edit cannot change the stock", swap.status >= 400, swap);
  const run2 = await api("/api/cron/desk", { auth: true });
  check("desk filled the edited order", run2.data?.filled === 1 && run2.data?.errors === 0, run2.data);
  const nvdaId = nvda.data?.order?.id as string;
  const remove = await api(`/api/orders/${nvdaId}`, { body: { action: "remove", ...(await signed("remove order", vault, nvdaId)) } });
  check("order removed", remove.status === 200, remove);
  const left = ((await api(`/api/orders?vault=${vault}`)).data?.orders ?? []).filter((o: { text: string }) => !o.text.startsWith("[removed]"));
  check("two orders left", left.length === 2, left.length);
  const badId = await api("/api/orders/not-an-id", { body: { action: "pause" } });
  check("a malformed order id is refused", badId.status === 400, badId.status);

  step("History");
  const hist = await api(`/api/history?vault=${vault}&range=7d`);
  check("value history has a point", (hist.data?.points?.length ?? 0) >= 1 && hist.data.points.at(-1).usd > 900, hist.data);
  const notVault = await api(`/api/history?vault=${owner.address}&range=7d`);
  check("no history for an address that is not a vault", notVault.data?.points?.length === 0, notVault.data);

  step("Share");
  const page = await fetch(`${APP}/v/${vault}`).then(async (r) => ({ status: r.status, html: await r.text() }));
  check("share page shows the vault and its trades", page.status === 200 && page.html.includes("Latest trades") && page.html.includes("Bought $60.00 of NVDA"), page.status);
  check("share page points at its own card", /og:image" content="[^"]*\/v\/0x[0-9a-fA-F]{40}\/opengraph-image/.test(page.html));
  const card = await fetch(`${APP}/v/${vault}/opengraph-image`);
  const png = new Uint8Array(await card.arrayBuffer());
  check("share card renders as a PNG", card.status === 200 && card.headers.get("content-type") === "image/png" && png[1] === 0x50 && png.length > 10_000, `${card.status} ${png.length}`);
  const stranger404 = await fetch(`${APP}/v/${owner.address}`).then((r) => r.text());
  check("no share page for an address that is not a vault", stranger404.includes("not found") || stranger404.includes("Not found") || stranger404.includes("404"));

  step("Stop-loss and target mix");
  const stop = await add("Stop-loss 0.1% on NVDA");
  check("stop-loss read as sell every share below cost", stop.status === 200 && stop.data?.order?.sell_all === true && stop.data?.order?.trigger?.kind === "below_cost", stop.data);
  const mix = await add("Keep 50% SPY, 50% USDG within 5 points, up to $30 a trade");
  check("target mix read as a Saver rebalance", mix.status === 200 && mix.data?.order?.kind === "rebalance" && mix.data?.order?.targets?.length === 2, mix.data);
  const run3 = await api("/api/cron/desk", { auth: true });
  check("desk ran the stop-loss and one rebalancing trade", run3.data?.filled === 2 && run3.data?.errors === 0, run3.data);
  const nvdaLeft = await pub.readContract({ address: NVDA.token as Address, abi: erc20Abi, functionName: "balanceOf", args: [vault] });
  check("stop-loss sold every NVDA share", nvdaLeft === 0n, String(nvdaLeft));
  const fills3 = (await api(`/api/fills?vault=${vault}`)).data?.fills ?? [];
  const sale = fills3.find((f: { symbol: string; side: string }) => f.symbol === "NVDA" && f.side === "sell");
  check("the sale is recorded against the stop-loss order", sale && sale.order_id === stop.data?.order?.id, sale);
  const reb = fills3.find((f: { order_id: string }) => f.order_id === mix.data?.order?.id);
  check("the Saver bought SPY toward its 50% target, $30 at most", reb && reb.agent === "saver" && reb.symbol === "SPY" && reb.side === "buy" && reb.usd <= 30.01 && reb.usd > 1, reb);
  const run4 = await api("/api/cron/desk", { auth: true });
  check("no second rebalance inside the hour", run4.data?.filled === 0, run4.data);

  step("Test on past prices");
  const simMix = await api("/api/simulate", { body: { text: "Keep 50% SPY, 50% USDG" } });
  check("a target mix is not run over the past", simMix.status === 200 && simMix.data?.result?.ok === false, simMix.data);

  step("Board and report");
  check("a vault is off the board by default", (await api(`/api/listing?vault=${vault}`)).data?.listed === false);
  const intruder = new Date().toISOString();
  const badList = await api("/api/listing", { body: { vault, on: true, issuedAt: intruder, signature: await stranger.signMessage({ message: ownerMessage("List vault", vault, LIST_DETAIL.on, intruder) }) } });
  check("only the owner can list a vault", badList.status === 403, badList);
  const list = await api("/api/listing", { body: { vault, on: true, ...(await signed("List vault", vault, LIST_DETAIL.on)) } });
  check("the owner lists the vault", list.status === 200 && list.data?.listed === true, list);
  const boardHtml = await fetch(`${APP}/vaults`).then((r) => r.text());
  check("the board shows it", boardHtml.includes(`/v/${vault}`), boardHtml.length);
  const report = await fetch(`${APP}/v/${vault}/report`).then(async (r) => ({ status: r.status, html: await r.text() }));
  check("the monthly report lists the trades", report.status === 200 && report.html.includes("Download CSV") && report.html.includes("NVDA") && report.html.includes("Desk fees"), report.status);

  step("Presets");
  const [steady, balanced] = presets(["NVDA", "SPY", "QQQ"], 100);
  const addPreset = async (p: { name: string; texts: string[] }, sigTexts = p.texts) =>
    api("/api/orders/preset", { body: { vault, name: p.name, texts: p.texts, ...(await signed("Add preset", vault, presetDetail(p.name, sigTexts))) } });
  const forged = await addPreset(balanced, ["Keep 90% QQQ, 10% USDG"]);
  check("a preset signed over other orders is refused", forged.status === 403, forged);
  const okPreset = await addPreset(balanced);
  check("the owner adds a one-click preset", okPreset.status === 200 && okPreset.data?.orders?.length === balanced.texts.length, okPreset.data);
  const full = await addPreset(steady);
  check("a preset that would pass the tier's order limit is refused whole", full.status === 409, full);

  step("Practice vault");
  const practice = await api("/api/demo/order", { body: { texts: ["Buy $25 of SPY every week"] } });
  check("a practice order is read by the Trader", practice.status === 200 && practice.data?.orders?.[0]?.kind === "dca", practice.data);
  const practiceRun = await api("/api/demo/run", { body: { state: { ...newDemo(Date.now()), orders: practice.data?.orders ?? [] } } });
  check("a practice run trades at the pool price, fee included, with nothing on chain", practiceRun.status === 200 && practiceRun.data?.filled === 1 && practiceRun.data.state.cash === 975 && practiceRun.data.state.units.SPY > 0, practiceRun.data && { filled: practiceRun.data.filled, cash: practiceRun.data.state?.cash });
  const badPractice = await api("/api/demo/run", { body: { state: { v: 1, cash: -1, orders: [], fills: [], log: [] } } });
  check("a damaged practice vault is refused", badPractice.status === 400, badPractice.status);

  step("Practice orders into the real vault");
  const pause = await api(`/api/orders/${id}`, { body: { action: "pause", ...(await signed("pause order", vault, id)) } });
  check("an order is paused", pause.status === 200 && pause.data?.order?.active === false, pause.data);
  const moveTexts = ["Buy $25 of QQQ every week"];
  const move = async (texts: string[], sigTexts = texts) => api("/api/orders/import", { body: { vault, texts, ...(await signed("Move practice orders", vault, practiceDetail(sigTexts))) } });
  const moveForged = await move(["Buy $90 of QQQ every week"], moveTexts);
  check("practice orders signed over other text are refused", moveForged.status === 403, moveForged);
  const moved = await move(moveTexts);
  check("a practice order moves into the vault with one signature", moved.status === 200 && moved.data?.orders?.length === 1 && moved.data.orders[0].kind === "dca", moved.data);
  const tooMany = await move(Array.from({ length: 8 }, (_, i) => `Buy $${20 + i} of SPY every week`));
  check("more than the tier allows is refused whole", tooMany.status === 409, tooMany);

  step("Price alerts");
  const setAlert = async (body: object, detail: string) => api("/api/alerts", { body: { vault, ...body, ...(await signed("Set price alert", vault, detail)) } });
  const now1 = await setAlert({ symbol: "NVDA", kind: "above", value: 1 }, "NVDA over $1");
  const later = await setAlert({ symbol: "SPY", kind: "below", value: 1 }, "SPY under $1");
  check("the owner sets two alerts", now1.status === 200 && later.status === 200, [now1, later]);
  const twice = await setAlert({ symbol: "SPY", kind: "below", value: 1 }, "SPY under $1");
  check("the same alert is not set twice", twice.status === 409, twice);
  const badAlert = await setAlert({ symbol: "SPY", kind: "below", value: 5 }, "SPY under $1");
  check("an alert signed for another price is refused", badAlert.status === 403, badAlert);

  // two calls at once: one works, the other is turned away
  const pair = await Promise.all([api("/api/cron/desk", { auth: true }), api("/api/cron/desk", { auth: true })]);
  const won = pair.find((x) => x.status === 200);
  check("two desk runs never overlap", Boolean(won) && pair.filter((x) => x.status === 409 && x.data?.busy).length === 1, pair);
  const bought = ((await api(`/api/fills?vault=${vault}`)).data?.fills ?? []) as { order_id: string; symbol: string; usd: number }[];
  check("the run bought the moved order and told of one alert", bought.filter((f) => f.order_id === moved.data.orders[0].id && f.symbol === "QQQ" && Math.abs(f.usd - 25) < 0.01).length === 1 && won?.data?.alerts === 1, [won?.data, bought.slice(-3)]);
  const alertsNow = (await api(`/api/alerts?vault=${vault}`)).data?.alerts as { symbol: string; active: boolean; fired_at: string | null; id: string }[];
  check("the alert that fired is off, the other still waits", alertsNow?.length === 2 && alertsNow[0].symbol === "SPY" && alertsNow[0].active && !alertsNow[1].active && Boolean(alertsNow[1].fired_at), alertsNow);
  const said = ((await api(`/api/council?vault=${vault}`)).data?.entries ?? []) as { kind: string; text: string }[];
  check("the desk log carries it", said.some((e) => e.kind === "note" && /^Price alert, NVDA over \$1: now \$/.test(e.text)), said.slice(0, 3));
  const drop = await api("/api/alerts", { body: { vault, remove: alertsNow[0].id, ...(await signed("Remove price alert", vault, alertsNow[0].id)) } });
  check("the owner removes an alert", drop.status === 200 && ((await api(`/api/alerts?vault=${vault}`)).data?.alerts ?? []).length === 1, drop);

  step("Notifications");
  const inside = "https://169.254.169.254/latest/meta-data";
  const ssrf = await api("/api/push", { body: { vault, endpoint: inside, p256dh: "x", auth: "x", ...(await signed("Turn on notifications", vault, deviceDetail(inside))) } });
  check("a push address that is not a browser's service is refused", ssrf.status === 400, ssrf);
  const device = "https://fcm.googleapis.com/fcm/send/fork-e2e";
  const noKeys = await api("/api/push", { body: { vault, endpoint: device, ...(await signed("Turn on notifications", vault, deviceDetail(device))) } });
  check("without push keys the desk says it is not switched on", noKeys.status === 503, noKeys);

  step("Brief archive");
  // two briefs written straight into this run's own data file
  const db = existsSync(STORE) ? JSON.parse(readFileSync(STORE, "utf8")) : { briefs: [], orders: [], council: [] };
  const brief = (day: string, headline: string) => ({ id: day, created_at: `${day}T12:30:00.000Z`, headline, summary: "A test brief for the archive.", notes: [{ symbol: "NVDA", stance: "hold", reason: "Test note." }], sources: [{ url: "https://example.com/a", title: "Example" }] });
  db.briefs = [brief("2026-01-05", "First archived headline"), brief("2026-01-06", "Second archived headline")];
  writeFileSync(STORE, JSON.stringify(db));
  const [day1, dayNone, dayCard, sitemap] = await Promise.all([
    fetch(`${APP}/brief/2026-01-05`).then(async (r) => ({ status: r.status, html: await r.text() })),
    fetch(`${APP}/brief/2026-01-07`).then(async (r) => ({ status: r.status, html: await r.text() })),
    fetch(`${APP}/brief/2026-01-05/opengraph-image`).then(async (r) => ({ status: r.status, type: r.headers.get("content-type"), size: (await r.arrayBuffer()).byteLength })),
    fetch(`${APP}/sitemap.xml`).then((r) => r.text()),
  ]);
  check("a day's brief has its own page, with the next day linked", day1.status === 200 && day1.html.includes("First archived headline") && day1.html.includes("/brief/2026-01-06"), day1.status);
  check("a day without a brief is a 404", dayNone.status === 404, dayNone.status);
  check("a day's brief has its own share card", dayCard.status === 200 && dayCard.type === "image/png" && dayCard.size > 10_000, dayCard);
  check("the sitemap lists every day", sitemap.includes("/brief/2026-01-05") && sitemap.includes("/brief/2026-01-06"), sitemap.length);

  step("Live prices");
  {
    const line = new AbortController();
    const res = await fetch(`${APP}/api/live`, { signal: line.signal });
    const reader = res.body!.getReader();
    const beats: { ok: boolean; q?: { symbol: string; price: number }[] }[] = [];
    let buf = "";
    void (async () => {
      const text = new TextDecoder();
      for (;;) {
        const { done, value } = await reader.read();
        if (done) return;
        buf += text.decode(value, { stream: true });
        const parts = buf.split("\n\n");
        buf = parts.pop()!;
        for (const p of parts) if (p.startsWith("data: ")) beats.push(JSON.parse(p.slice(6)));
      }
    })().catch(() => {});
    await until("the first prices", async () => beats.length > 0, 15_000);
    check("the live line opens with every price", res.headers.get("content-type")?.startsWith("text/event-stream") === true && beats[0].q?.length === 14 && beats[0].q.every((x) => x.price > 0), beats[0]);
    // move the NVDA pool 100 ticks (1%) and wait for the page's side of the line to hear it
    const before = beats[0].q!.find((x) => x.symbol === "NVDA")!.price;
    const slot0 = BigInt(await rpc("eth_getStorageAt", [NVDA.pool, "0x0", "latest"]));
    const tick = BigInt.asIntN(24, (slot0 >> 160n) & 0xffffffn);
    const moved0 = (slot0 & ~(0xffffffn << 160n)) | (BigInt.asUintN(24, tick + 100n) << 160n);
    const word = (x: bigint) => `0x${x.toString(16).padStart(64, "0")}`;
    await rpc("anvil_setStorageAt", [NVDA.pool, word(0n), word(moved0)]);
    const at = Date.now();
    const after = await until("the moved price", async () => beats.slice(1).flatMap((b) => b.q ?? []).find((x) => x.symbol === "NVDA" && Math.abs(x.price / before - 1) > 0.005), 15_000).catch(() => null);
    check(`a price that moves on chain reaches the page in seconds (${((Date.now() - at) / 1000).toFixed(1)}s)`, Boolean(after) && Date.now() - at < 8_000, beats.slice(-3));
    check("quiet pools are not sent again", beats.slice(1).every((b) => (b.q?.length ?? 0) < 14), beats.length);
    await rpc("anvil_setStorageAt", [NVDA.pool, word(0n), word(slot0)]);
    line.abort();
  }

  step("Status and record");
  const framed = await fetch(`${APP}/app`);
  check("no other site can frame the app", framed.headers.get("x-frame-options") === "DENY" && /frame-ancestors 'none'/.test(framed.headers.get("content-security-policy") ?? ""), framed.status);
  const status = await fetch(`${APP}/status`).then((r) => r.text());
  check("the status page shows recorded desk runs and the executor's gas", status.includes("ran cleanly") && /\d\.\d{4} ETH for gas/.test(status) && status.includes("Price pools"), status.length);
  check("the status page draws the 30-day history", status.includes("Last 30 days") && /runs were clean/.test(status.replace(/<!-- -->/g, "")), status.length);
  const record = await fetch(`${APP}/brief/record`);
  check("the track record page renders", record.status === 200 && (await record.text()).includes("Track record."), record.status);
  const manifest = await fetch(`${APP}/manifest.webmanifest`).then((r) => r.json());
  check("the app can be installed: manifest with shortcuts, worker and offline page", manifest.shortcuts?.length === 4 && (await fetch(`${APP}/sw.js`)).ok && (await fetch(`${APP}/offline`)).ok, manifest.shortcuts?.length);

  step("Test on past prices, the pool's own record");
  // a fresh fork loads the pool's oracle slots from the remote chain one by one: slow, and it holds up
  // everything else on the fork, so it comes last
  const sim = await until(
    "the pool's price record",
    async () => {
      const r = await api("/api/simulate", { body: { text: "Buy $25 of SPY every week" } });
      return r.status === 200 ? r : null;
    },
    180_000,
  ).catch(() => ({ status: 0, data: null as null | { days: number; result: { ok: boolean; fills: unknown[] } } }));
  check("a schedule is run over the pool's own record", sim.status === 200 && sim.data?.result?.ok === true && sim.data.days >= 1 && sim.data.result.fills.length >= 1, sim.data && { days: sim.data.days, fills: sim.data.result?.fills?.length });

  if (process.env.KEEP === "1") {
    console.log(`\nKept running for a look: ${APP}/v/${vault}  (stop with Ctrl+C)`);
    await new Promise(() => {});
  }
}

for (const sig of ["SIGINT", "SIGTERM"] as const) process.on(sig, () => process.exit(failed ? 1 : 0));
main()
  .catch((e) => {
    failed++;
    console.log(`\n  FAIL ${e instanceof Error ? e.message : e}`);
  })
  .finally(() => {
    stopAll();
    rmSync(path.join(ROOT, DIST), { recursive: true, force: true, maxRetries: 5, retryDelay: 500 });
    console.log(`\n${passed} passed, ${failed} failed, ${Math.round((Date.now() - t0) / 1000)}s`);
    process.exit(failed ? 1 : 0);
  });
