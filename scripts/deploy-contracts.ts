/**
 * Deploys the BARYON factory. The fork test runs this very file, so what goes to mainnet has been rehearsed.
 *
 *   npm run deploy:contracts            checks everything and simulates; sends nothing
 *   npm run deploy:contracts -- --yes   the same checks, then deploys and reads the result back
 *
 * Settings come from the environment (or .env.local):
 *   ROBINHOOD_RPC_URL       the chain to deploy to
 *   DEPLOYER_PRIVATE_KEY    pays for the deploy and becomes the factory's admin (unless ADMIN is set)
 *   EXECUTOR_PRIVATE_KEY    the agents' key; only its address goes on-chain (or set EXECUTOR to the address)
 *   TREASURY                where the desk fee goes
 *   FEE_BPS                 20 = 0.20%
 */
import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { createPublicClient, erc20Abi, formatEther, formatUnits, getAddress, http, isAddress, parseAbi, zeroAddress, type Address } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { MARKETS } from "../lib/markets";

const ROOT = path.resolve(import.meta.dirname, "..");
const envFile = path.join(ROOT, ".env.local");
if (existsSync(envFile)) process.loadEnvFile(envFile); // values already in the environment win
const SEND = process.argv.includes("--yes");
const RPC = process.env.ROBINHOOD_RPC_URL || "https://robinhood.drpc.org";
const USDG: Address = "0x5fc5360D0400a0Fd4f2af552ADD042D716F1d168";
const ROUTER: Address = "0xCaf681a66D020601342297493863E78C959E5cb2";
const V3_FACTORY: Address = "0x1f7d7550B1b028f7571E69A784071F0205FD2EfA";
const EXECUTOR_GAS = 2_000_000_000_000_000n; // 0.002 ETH: below this the status page calls the executor low

const stop = (why: string): never => {
  console.error(`\nStopped: ${why}\nNothing was sent.`);
  process.exit(1);
};
const ok = (line: string) => console.log(`  ok   ${line}`);
const key = (name: string) => {
  const k = process.env[name];
  if (!k) return null;
  const hex = k.startsWith("0x") ? k : `0x${k}`;
  if (!/^0x[0-9a-fA-F]{64}$/.test(hex)) return stop(`${name} is not a private key.`);
  return privateKeyToAccount(hex as `0x${string}`);
};
const address = (name: string, fallback?: string) => {
  const a = process.env[name] || fallback;
  if (!a || !isAddress(a) || a === zeroAddress) return stop(`${name} needs an address.`);
  return getAddress(a);
};

const deployer = key("DEPLOYER_PRIVATE_KEY") ?? stop("DEPLOYER_PRIVATE_KEY is not set.");
const admin = address("ADMIN", deployer.address);
const executor = address("EXECUTOR", key("EXECUTOR_PRIVATE_KEY")?.address);
const treasury = address("TREASURY");
const feeBps = Number(process.env.FEE_BPS || 20);
const pub = createPublicClient({ transport: http(RPC, { timeout: 30_000 }) });

console.log("\nSettings");
if (!Number.isInteger(feeBps) || feeBps < 0 || feeBps > 50) stop("FEE_BPS must be between 0 and 50.");
if (executor === admin || executor === deployer.address) stop("The executor must be its own wallet: its key sits on the server, the admin's never should.");
if (executor === treasury) stop("The treasury must not be the executor: fees would pile up in the server's wallet.");
console.log(`  admin      ${admin}\n  executor   ${executor}\n  treasury   ${treasury}\n  fee        ${feeBps / 100}%`);

console.log("\nChain");
const id = await pub.getChainId().catch(() => stop("the RPC did not answer."));
if (id !== 4663) stop(`the RPC is chain ${id}, not Robinhood Chain (4663).`);
ok("Robinhood Chain, id 4663");
for (const [name, a] of [["USDG", USDG], ["Uniswap router", ROUTER], ["Uniswap v3 factory", V3_FACTORY]] as const) {
  if (!(await pub.getCode({ address: a }))) stop(`no contract at the ${name} address ${a}.`);
}
if ((await pub.readContract({ address: USDG, abi: erc20Abi, functionName: "decimals" })) !== 6) stop("USDG does not have 6 decimals.");
ok("USDG, the router and the v3 factory are where the contract expects them");
const v3 = parseAbi(["function getPool(address, address, uint24) view returns (address)"]);
const pools = await Promise.all(MARKETS.map((m) => pub.readContract({ address: V3_FACTORY, abi: v3, functionName: "getPool", args: [USDG, m.token as Address, m.fee] })));
const wrong = MARKETS.filter((m, i) => pools[i].toLowerCase() !== m.pool.toLowerCase()).map((m) => m.symbol);
if (wrong.length) stop(`the pool on record is not the factory's for ${wrong.join(", ")}.`);
ok(`all ${MARKETS.length} stock pools match the v3 factory`);
const [purse, gas] = await Promise.all([pub.getBalance({ address: deployer.address }), pub.getBalance({ address: executor })]);
if (purse === 0n) stop(`the deployer ${deployer.address} has no ETH.`);
ok(`deployer holds ${formatEther(purse)} ETH`);

console.log(SEND ? "\nDeploy" : "\nSimulation (nothing is sent)");
const run = spawnSync(path.join(os.homedir(), ".foundry", "bin", "forge"), ["script", "script/Deploy.s.sol", "--rpc-url", RPC, "--sender", deployer.address, ...(SEND ? ["--broadcast", "--slow"] : [])], {
  cwd: path.join(ROOT, "contracts"),
  // the key travels in the environment, never on the command line where other programs can read it
  env: { ...process.env, DEPLOYER_PRIVATE_KEY: BigInt(process.env.DEPLOYER_PRIVATE_KEY!.replace(/^(0x)?/, "0x")).toString(), ADMIN: admin, TREASURY: treasury, EXECUTOR: executor, FEE_BPS: String(feeBps) },
  encoding: "utf8",
});
const out = `${run.stdout}\n${run.stderr}`;
const factory = run.stdout.match(/BaryonFactory:\s*(0x[0-9a-fA-F]{40})/)?.[1] as Address | undefined;
if (run.status !== 0 || !factory) {
  console.error(out.slice(-1500));
  console.error("\nThe deploy script failed. Look at the message above before trying again.");
  process.exit(1);
}
const cost = out.match(/Estimated amount required:\s*([0-9.]+)/)?.[1];
if (!SEND) {
  ok(`the deploy goes through in simulation${cost ? `, for about ${cost} ETH` : ""}`);
  if (cost && Number(cost) > Number(formatEther(purse))) stop(`the deployer needs about ${cost} ETH.`);
  console.log("\nReady. Run it again with --yes to deploy.");
  process.exit(0);
}

console.log("\nRead back");
const abi = parseAbi(["function admin() view returns (address)", "function treasury() view returns (address)", "function defaultExecutor() view returns (address)", "function feeBps() view returns (uint16)", "function implementation() view returns (address)", "function vaultCount() view returns (uint256)"]);
const f = { address: factory, abi } as const;
let code: string | undefined;
for (let i = 0; i < 20 && !code; i++) {
  code = await pub.getCode({ address: factory });
  if (!code) await new Promise((r) => setTimeout(r, 1500));
}
if (!code) {
  console.error(`No contract at ${factory} yet. Check the transaction in contracts/broadcast before trying again.`);
  process.exit(1);
}
const [a, t, e, b, impl, n] = await Promise.all([
  pub.readContract({ ...f, functionName: "admin" }),
  pub.readContract({ ...f, functionName: "treasury" }),
  pub.readContract({ ...f, functionName: "defaultExecutor" }),
  pub.readContract({ ...f, functionName: "feeBps" }),
  pub.readContract({ ...f, functionName: "implementation" }),
  pub.readContract({ ...f, functionName: "vaultCount" }),
]);
if (a !== admin || t !== treasury || e !== executor || b !== feeBps || n !== 0n || !(await pub.getCode({ address: impl }))) {
  console.error("The factory on-chain does not match the settings:", { a, t, e, b, n, impl });
  process.exit(1);
}
ok("admin, treasury, executor and fee are what was asked for");
if (gas < EXECUTOR_GAS) console.log(`  note the executor holds ${formatUnits(gas, 18)} ETH: send it a little before switching the desk on`);
console.log(`\nBaryonFactory: ${factory}\nVault implementation: ${impl}\n\nPut these in the site's settings:\n  NEXT_PUBLIC_BARYON_FACTORY=${factory}\n  NEXT_PUBLIC_FEE_BPS=${feeBps}`);
