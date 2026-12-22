/**
 * Shared setup for the LOCAL Level 3 Direct4337 runs (scripts/level3DirectE2E.ts and
 * scripts/level3AltoPatchEvidence.ts) against scripts/level3-local-stack.sh: Anvil 1.8.5 fork of Sepolia
 * plus Alto 0.0.21 in safe mode WITH the SyncNode decoding patch (tools/alto). Uses Anvil's public
 * development keys and refuses any node that is not Anvil. No dotenv: the real keys in .env are never read.
 */
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import express from "express";
import pg from "pg";
import {
  createPublicClient,
  createTestClient,
  createWalletClient,
  encodeDeployData,
  getAddress,
  http,
  parseAbi,
  parseEther,
  type Address,
  type Hex,
  type PrivateKeyAccount,
} from "viem";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { requireInternalApiKey } from "../src/auth/middleware.js";
import { applySchema } from "../src/db/migrate.js";
import { resolveDirect4337Settings, serializeDirect4337ConfigFile, type Direct4337Settings } from "../src/level3/direct4337Config.js";
import { deployDirect4337Generation, parseDirect4337DeployRequest } from "../src/level3/direct4337Deploy.js";
import { createDirect4337OpsChain, readForgeArtifact, withGasMargin } from "../src/level3/direct4337OpsChain.js";
import { provisionDirect4337Controller } from "../src/level3/direct4337Provision.js";
import { PostgresDirect4337Registry, type Direct4337RegistryEntry } from "../src/level3/direct4337Registry.js";
import { assembleDirect4337Service, mountDirect4337, type Direct4337Service } from "../src/level3/direct4337Service.js";
import { controlledUserOperationTypedData } from "../src/sponsored/accounts.js";
import { ENTRY_POINT_V07 } from "../src/sponsored/plan.js";
import { startLocalPostgres } from "./pglite.js";

export const PACKAGE_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
export const ANVIL_URL = process.env.L3_E2E_ANVIL_URL ?? "http://127.0.0.1:8545";
export const BUNDLER_URL = process.env.L3_E2E_BUNDLER_URL ?? "http://127.0.0.1:4337";
export const BASELINE_BUNDLER_URL = process.env.L3_E2E_BASELINE_BUNDLER_URL ?? "http://127.0.0.1:4338";
export const ALTO_LOG = process.env.L3_E2E_ALTO_LOG ?? "\\\\wsl.localhost\\Ubuntu\\tmp\\level3-local-stack\\alto.log";
export const CHAIN_ID = 11155111;
export const PERMIT2: Address = "0x000000000022D473030F116dDEE9F6B43aC78BA3";
export const EVIDENCE_SCOPE =
  "LOCAL ONLY: Anvil 1.8.5 fork of Sepolia + @pimlico/alto 0.0.21 safe mode WITH the SyncNode v0.7 decoding patch " +
  "(tools/alto). Not Sepolia hosted-bundler evidence and not a substitute for the Sepolia real-wallet E2E.";
const INTERNAL_KEY = "level3-e2e-local-internal-key";
/**
 * Fresh keys per run. Anvil's public development keys are unusable on a Sepolia fork: all ten carry
 * EIP-7702 sweeper delegations on Sepolia (verified 2026-10-19), which corrupts any flow that sends them ETH.
 */
export function freshAccount(): PrivateKeyAccount {
  return privateKeyToAccount(generatePrivateKey());
}
export const LIFETIME = 1_000_000n;

export type Json = Record<string, unknown>;
export function check(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(`E2E_ASSERTION_FAILED: ${message}`);
}
export function log(event: Json): void {
  console.log(JSON.stringify({ at: new Date().toISOString(), ...event }));
}
export const sleep = (ms: number) => new Promise((done) => setTimeout(done, ms));
export function str(value: unknown, what: string): string {
  check(typeof value === "string", `${what} is a string`);
  return value;
}
export function obj(value: unknown, what: string): Json {
  check(typeof value === "object" && value !== null && !Array.isArray(value), `${what} is an object`);
  const out: Json = {};
  for (const [k, v] of Object.entries(value)) out[k] = v;
  return out;
}
export const sha256 = (text: string) => createHash("sha256").update(text).digest("hex");
export const jsonText = (value: unknown) => JSON.stringify(value, (_k, v: unknown) => (typeof v === "bigint" ? v.toString() : v), 2);

export async function bundlerRpc(url: string, method: string, params: readonly unknown[]): Promise<{ result?: unknown; error?: { code?: number; message?: string } }> {
  const response = await fetch(url, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
  });
  const body = obj(await response.json(), `${method} response`);
  return body.error === undefined ? { result: body.result } : { error: obj(body.error, "rpc error") };
}

export function altoLogText(): string | null {
  return existsSync(ALTO_LOG) ? readFileSync(ALTO_LOG, "utf8").replace(/\u001b\[[0-9;]*m/g, "") : null;
}

export const erc20Abi = parseAbi([
  "function allowance(address,address) view returns (uint256)",
  "function balanceOf(address) view returns (uint256)",
  "function mint(address,uint256)",
  "function approve(address,uint256)",
]);
export const spenderAbi = parseAbi([
  "function activated() view returns (bool)",
  "function pull(uint160 amount)",
]);
const permit2Abi = parseAbi(["function allowance(address,address,address) view returns (uint160,uint48,uint48)"]);
const paymasterAbi = parseAbi(["function deposit() payable", "function addStake(uint32 unstakeDelaySec) payable"]);

export async function setupLocalLevel3(options: { runName: string; controllers: Record<string, PrivateKeyAccount>; paymasterValiditySeconds: number }) {
  const publicClient = createPublicClient({ transport: http(ANVIL_URL) });
  const testClient = createTestClient({ mode: "anvil", transport: http(ANVIL_URL) });
  const deployer = freshAccount();
  const deployerWallet = createWalletClient({ account: deployer, transport: http(ANVIL_URL) });
  const paymasterSignerKey = generatePrivateKey();
  const paymasterSigner = privateKeyToAccount(paymasterSignerKey);
  const operator = freshAccount();
  const treasury = freshAccount().address;

  // Safety: local Anvil fork of Sepolia only, with a patched safe-mode bundler serving EntryPoint v0.7.
  const clientVersion = await publicClient.request({ method: "web3_clientVersion" });
  check(typeof clientVersion === "string" && clientVersion.toLowerCase().startsWith("anvil/"), `node is Anvil (got ${String(clientVersion)})`);
  check((await publicClient.getChainId()) === CHAIN_ID, "chain id 11155111 (Sepolia fork)");
  // Every local actor must be a plain, code-free EOA on the fork.
  const actors: Record<string, Address> = { deployer: deployer.address, paymasterSigner: paymasterSigner.address, operator: operator.address, treasury };
  for (const [name, account] of Object.entries(options.controllers)) actors[`controller${name}`] = account.address;
  for (const [name, address] of Object.entries(actors)) {
    const code = await publicClient.getCode({ address });
    check(code === undefined || code === "0x", `${name} ${address} has no code on the fork`);
  }
  await testClient.setBalance({ address: deployer.address, value: parseEther("100") });
  await testClient.setBalance({ address: operator.address, value: parseEther("1") });
  check((await publicClient.getCode({ address: ENTRY_POINT_V07 }))?.length, "EntryPoint v0.7 present on the fork");
  const supported = await bundlerRpc(BUNDLER_URL, "eth_supportedEntryPoints", []);
  check(JSON.stringify(supported.result ?? "").toLowerCase().includes(ENTRY_POINT_V07.toLowerCase()), "bundler serves EntryPoint v0.7");
  check(altoLogText()?.includes("Server listening") ?? false, `patched Alto log readable at ${ALTO_LOG}`);

  async function deploy(name: string, args: readonly unknown[]): Promise<Address> {
    const artifact = readForgeArtifact(PACKAGE_ROOT, name);
    const data = encodeDeployData({ abi: artifact.abi, bytecode: artifact.bytecode, args });
    const gas = withGasMargin(await publicClient.estimateGas({ account: deployer, data }));
    const hash = await deployerWallet.sendTransaction({ data, gas, chain: null });
    const receipt = await publicClient.waitForTransactionReceipt({ hash });
    check(receipt.status === "success" && receipt.contractAddress, `${name} deployed`);
    return getAddress(receipt.contractAddress);
  }
  async function send(hash: Hex, what: string): Promise<void> {
    check((await publicClient.waitForTransactionReceipt({ hash })).status === "success", what);
  }
  /** A Level 2 style SponsoredPlanPaymaster signed by the shared local signer. */
  async function deployPaymaster(args: { depositEth: string | null; stakeEth: string | null }): Promise<Address> {
    const paymaster = await deploy("SponsoredPlanPaymaster", [ENTRY_POINT_V07, paymasterSigner.address, deployer.address]);
    if (args.depositEth !== null) {
      await send(
        await deployerWallet.writeContract({ address: paymaster, abi: paymasterAbi, functionName: "deposit", value: parseEther(args.depositEth), chain: null }),
        "paymaster deposit",
      );
    }
    if (args.stakeEth !== null) {
      await send(
        await deployerWallet.writeContract({ address: paymaster, abi: paymasterAbi, functionName: "addStake", args: [86_400], value: parseEther(args.stakeEth), chain: null }),
        "paymaster addStake",
      );
    }
    return paymaster;
  }

  const paymaster = await deployPaymaster({ depositEth: "1", stakeEth: "1" });
  const token = await deploy("ResetFirstERC20", []);
  log({ event: "local-setup", paymaster, token });

  const request = parseDirect4337DeployRequest({
    network: "anvil-sepolia-fork",
    chainId: CHAIN_ID,
    generationId: `l3-anvil-${Date.now()}`,
    paymaster,
    paymasterSigner: paymasterSigner.address,
    permit2: PERMIT2,
    policyTemplate: {
      version: 1,
      token,
      treasury,
      operator: operator.address,
      guardian: deployer.address,
      maxPerOperation: (LIFETIME / 10n).toString(),
      maxPerDay: (LIFETIME / 2n).toString(),
      lifetimeBudget: LIFETIME.toString(),
      policyTtlSeconds: 30 * 86_400,
      permittedOperations: `0x${"00".repeat(32)}`,
    },
    tokens: [{ address: token, category: "RESET_FIRST", reviewedAt: new Date().toISOString().slice(0, 10) }],
    issuance: { planTtlSeconds: 900, minActiveWindowSeconds: 3_600, confirmations: 2 },
  });
  check(request.ok, "deploy request parses");
  const opsChain = createDirect4337OpsChain({
    publicClient,
    wallet: deployerWallet,
    artifacts: {
      accountFactory: readForgeArtifact(PACKAGE_ROOT, "Controlled4337AccountFactory"),
      policyFactory: readForgeArtifact(PACKAGE_ROOT, "Level3PolicyFactory"),
    },
  });
  const { config } = await deployDirect4337Generation({ request: request.request, existing: null, chain: opsChain, log });
  const reverified = await deployDirect4337Generation({ request: request.request, existing: config, chain: opsChain, log });
  check(!reverified.deployed, "re-running deployment only re-verifies");

  const runDir = join(PACKAGE_ROOT, "work", options.runName, new Date().toISOString().replace(/[:.]/g, "-"));
  mkdirSync(runDir, { recursive: true });
  const configPath = join(runDir, "level3.direct4337.anvil.json");
  writeFileSync(configPath, serializeDirect4337ConfigFile(config));

  function settingsWith(level3DailyWei: bigint): Direct4337Settings {
    const resolution = resolveDirect4337Settings(
      { enabled: true, configPath, dailyBudgetWei: level3DailyWei, maxFeeWei: 100_000_000_000n },
      (path) => readFileSync(path, "utf8"),
      {
        chainId: CHAIN_ID,
        allowedTokens: [token],
        bundlerUrl: BUNDLER_URL,
        paymaster,
        paymasterSignerKey: paymasterSignerKey,
        paymasterValiditySeconds: options.paymasterValiditySeconds,
        paymasterVerificationGasLimit: 60_000n,
        minPaymasterStakeWei: parseEther("1"),
        globalDailyWei: parseEther("1"),
        maxOpCostWei: parseEther("0.05"),
        maxOpGas: 2_500_000n,
        maxPreVerificationGas: 200_000n,
        maxPriorityFeeWei: 3_000_000_000n,
      },
    );
    check(resolution.enabled, `settings resolve (${resolution.enabled ? "" : resolution.problems.join(",")})`);
    return resolution.settings;
  }

  const postgres = await startLocalPostgres();
  const pool = new pg.Pool({ connectionString: postgres.databaseUrl, max: 1 });
  await applySchema(pool, { reset: true });
  const registry = new PostgresDirect4337Registry(pool);
  const entries: Record<string, Direct4337RegistryEntry> = {};
  for (const [name, account] of Object.entries(options.controllers)) {
    const first = await provisionDirect4337Controller({ config, controller: account.address, registry, chain: opsChain, log });
    const again = await provisionDirect4337Controller({ config, controller: account.address, registry, chain: opsChain, log });
    check(!again.createdAccount && !again.deployedSpender, `provisioning ${name} is re-runnable`);
    entries[name] = first.entry;
  }

  const serviceLog: Json[] = [];
  const servers: { close: () => Promise<void> }[] = [];
  async function serve(s: Direct4337Settings): Promise<{ url: string; service: Direct4337Service }> {
    const assembled: { service: Direct4337Service | null } = { service: null };
    const mount = mountDirect4337({
      flagEnabled: true,
      resolve: () => ({ enabled: true, settings: s }),
      assemble: (resolved) => {
        assembled.service = assembleDirect4337Service({
          settings: resolved,
          pool,
          rpcUrl: ANVIL_URL,
          internalApiKey: INTERNAL_KEY,
          log: (event) => serviceLog.push(event),
        });
        return assembled.service;
      },
      requireInternal: requireInternalApiKey(INTERNAL_KEY),
      log,
    });
    const service = assembled.service;
    check(mount.enabled && service !== null, "mount enabled");
    const app = express();
    app.use(express.json());
    app.use("/api/level3/direct", mount.router);
    const server = app.listen(0, "127.0.0.1");
    await new Promise<void>((done) => server.once("listening", () => done()));
    servers.push({ close: () => new Promise((done) => server.close(() => done())) });
    const info = server.address();
    check(info !== null && typeof info !== "string", "server port");
    return { url: `http://127.0.0.1:${info.port}/api/level3/direct`, service };
  }

  async function post(base: string, path: string, body: Json, key = INTERNAL_KEY): Promise<{ status: number; body: Json }> {
    const response = await fetch(`${base}/${path}`, {
      method: "POST",
      headers: { "content-type": "application/json", "x-internal-api-key": key },
      body: JSON.stringify(body),
    });
    return { status: response.status, body: obj(await response.json(), `${path} response`) };
  }
  type Plan = { planId: string; planHash: string; plan: Json; state: string };
  async function planFor(base: string, controller: PrivateKeyAccount): Promise<Plan> {
    const res = await post(base, "plan", { controller: controller.address, chainId: CHAIN_ID });
    check(res.status === 200, `plan ${res.status} ${JSON.stringify(res.body)}`);
    const plan = obj(res.body.plan, "plan");
    return { planId: str(plan.planId, "planId"), planHash: str(plan.planHash, "planHash"), plan, state: str(res.body.state, "state") };
  }
  const binding = (controller: PrivateKeyAccount, p: { planId: string; planHash: string }) => ({
    controller: controller.address,
    chainId: CHAIN_ID,
    planId: p.planId,
    planHash: p.planHash,
  });
  /** Client-side check before signing: rebuild the typed data from the returned userOpHash and the plan's account. */
  function checkedTypedData(prepared: Json, plan: Json) {
    const userOpHash = str(prepared.userOpHash, "userOpHash");
    check(/^0x[0-9a-f]{64}$/i.test(userOpHash), "userOpHash shape");
    const local = controlledUserOperationTypedData({
      account: getAddress(str(plan.executionAccount, "executionAccount")),
      chainId: CHAIN_ID,
      userOpHash: `0x${userOpHash.slice(2)}`,
    });
    check(JSON.stringify(prepared.typedData) === JSON.stringify(local), "server typed data equals the locally rebuilt one");
    return local;
  }
  async function untilFinal(base: string, controller: PrivateKeyAccount, p: { planId: string; planHash: string }): Promise<Json> {
    for (let i = 0; i < 90; i++) {
      const res = await post(base, "status", binding(controller, p));
      const state = typeof res.body.state === "string" ? res.body.state : undefined;
      if (state === "CONFIRMED" || state === "REVERTED" || state === "EXPIRED") return res.body;
      await sleep(2_000);
    }
    throw new Error("E2E_TIMEOUT waiting for a final state");
  }
  async function submitSigned(base: string, controller: PrivateKeyAccount, p: Plan, prepared: Json): Promise<Json> {
    const typed = checkedTypedData(prepared, p.plan);
    const signature = await controller.signTypedData(typed);
    const submitted = await post(base, "submit", { ...binding(controller, p), signature });
    check(submitted.status === 200, `submit ${submitted.status} ${JSON.stringify(submitted.body)}`);
    // UNKNOWN right after submit means the bundler refused or did not answer; its reason is in the Alto log.
    check(submitted.body.state === "SUBMITTING", `submit accepted by the bundler (state ${String(submitted.body.state)}; see ${ALTO_LOG})`);
    return untilFinal(base, controller, p);
  }
  async function readback(name: string) {
    const e = entries[name];
    check(e !== undefined, `entry ${name}`);
    const [activated, erc20, [p2Amount, p2Expiration]] = await Promise.all([
      publicClient.readContract({ address: e.spender, abi: spenderAbi, functionName: "activated" }),
      publicClient.readContract({ address: token, abi: erc20Abi, functionName: "allowance", args: [e.executionAccount, PERMIT2] }),
      publicClient.readContract({ address: PERMIT2, abi: permit2Abi, functionName: "allowance", args: [e.executionAccount, token, e.spender] }),
    ]);
    return { activated, erc20Allowance: erc20.toString(), permit2Amount: p2Amount.toString(), permit2Expiration: Number(p2Expiration) };
  }
  async function close(): Promise<void> {
    await Promise.all(servers.map((server) => server.close()));
    await pool.end();
    await postgres.close();
  }
  return {
    publicClient,
    testClient,
    deployer,
    deployerWallet,
    paymasterSigner,
    operator,
    treasury,
    paymaster,
    token,
    config,
    runDir,
    pool,
    entries,
    serviceLog,
    clientVersion,
    deploy,
    deployPaymaster,
    send,
    settingsWith,
    serve,
    post,
    planFor,
    binding,
    checkedTypedData,
    untilFinal,
    submitSigned,
    readback,
    close,
  };
}
