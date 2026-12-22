/**
 * Local HTTP harness for the Level 3 EOA path: plan issuance, the ERC-7677 gate, reconciliation and
 * read-only snapshots, plus the wallet test page (scripts/level3-eoa7702-e2e.html).
 *
 *   npx tsx scripts/level3Eoa7702Harness.ts [--sponsor] [--port 8770] [--first-upgrade-pvg-exception <fixed deployment file>]
 *
 * `--first-upgrade-pvg-exception` (Sepolia T1 test exception, never a production default) lets the
 * fixed file's owner, Policy and Spender carry preVerificationGas up to 500,000 on the first upgrade;
 * the registry must still list exactly that Spender and policyHash. Each owner can claim it once.
 *
 * Default is DRY-RUN: final paymaster requests are refused before the gate (no reservation, no
 * signature); stub requests are served. `--sponsor` enables final signing with the shared paymaster
 * signer — a wallet can then submit a sponsored operation, i.e. a real Sepolia transaction.
 *
 * Needs LEVEL3_EOA7702_ENABLED=true, LEVEL3_EOA7702_CONFIG, LEVEL3_EOA7702_ALLOWED_SENDERS,
 * LEVEL3_EOA7702_DAILY_BUDGET_WEI, LEVEL3_EOA7702_MAX_FEE_WEI and the shared SPONSOR_* settings.
 * Uses DATABASE_URL, or the PGlite dir LOCAL_PGLITE_DIR (default .pglite-dev; stop dev:local-db first).
 * Plan tokens, session ids, keys and RPC URLs are never printed.
 */
import "dotenv/config";
import { randomBytes, randomUUID } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import pg from "pg";
import { createPublicClient, erc20Abi, formatEther, getAddress, http, isAddress, type Hex } from "viem";
import { entryPoint07Abi } from "viem/account-abstraction";
import { privateKeyToAccount } from "viem/accounts";
import { applySchema } from "../src/db/migrate.js";
import { resolveEoa7702Settings } from "../src/level3/eoa7702/eoa7702Config.js";
import { parseEoa7702Authorization, verifyEoa7702Authorization } from "../src/level3/eoa7702/authorization.js";
import { parseEoa7702FixedDeployment } from "../src/level3/eoa7702/eoa7702DeployPlan.js";
import {
  EOA7702_FIRST_UPGRADE_PVG_CEILING,
  createEoa7702Gate,
  eoa7702GasLimitRefusals,
  type Eoa7702FirstUpgradePvgException,
  type Eoa7702GateLimits,
} from "../src/level3/eoa7702/eoa7702Gate.js";
import { maxUserOperationCost, parseUserOperation, signableUserOperation } from "../src/sponsored/userOperation.js";
import { createEoa7702IssuanceReads, createEoa7702Issuer } from "../src/level3/eoa7702/eoa7702Issuance.js";
import { createEoa7702ReconcileReads, createEoa7702Reconciler } from "../src/level3/eoa7702/eoa7702Reconciler.js";
import { PostgresEoa7702Registry, createEoa7702RegistryReads } from "../src/level3/eoa7702/eoa7702Registry.js";
import { readEoa7702Snapshot } from "../src/level3/eoa7702/eoa7702Snapshot.js";
import { PostgresEoa7702Store, type Eoa7702Record } from "../src/level3/eoa7702/eoa7702Store.js";
import { describeRequestError, handlePaymasterRequest, readRequestText } from "../src/level3/eoa7702/paymasterEndpoint.js";
import { startLocalPostgres } from "./pglite.js";

const { values } = parseArgs({
  options: {
    sponsor: { type: "boolean", default: false },
    port: { type: "string", default: "8770" },
    "first-upgrade-pvg-exception": { type: "string" },
  },
});
const MODE = values.sponsor ? "sponsor" : "dry-run";
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const env = process.env;
const wei = (name: string): bigint | undefined => (env[name] && /^\d+$/.test(env[name] ?? "") ? BigInt(env[name] ?? "0") : undefined);
const int = (name: string, fallback: number): number => (env[name] && /^\d+$/.test(env[name] ?? "") ? Number(env[name]) : fallback);
const log = (event: Record<string, unknown>) => console.log(JSON.stringify({ at: new Date().toISOString(), ...event }));

const rawSignerKey = env.SPONSOR_PAYMASTER_SIGNER_KEY?.trim();
const signerKey: Hex | undefined = rawSignerKey && /^(0x)?[0-9a-fA-F]{64}$/.test(rawSignerKey) ? `0x${rawSignerKey.replace(/^0x/, "")}` : undefined;
const sharedPaymaster = env.SPONSOR_PAYMASTER_ADDRESS && isAddress(env.SPONSOR_PAYMASTER_ADDRESS) ? getAddress(env.SPONSOR_PAYMASTER_ADDRESS) : undefined;
const resolved = resolveEoa7702Settings(
  {
    enabled: env.LEVEL3_EOA7702_ENABLED === "true",
    configPath: env.LEVEL3_EOA7702_CONFIG,
    allowedSenders: env.LEVEL3_EOA7702_ALLOWED_SENDERS,
    dailyBudgetWei: wei("LEVEL3_EOA7702_DAILY_BUDGET_WEI"),
    maxFeeWei: wei("LEVEL3_EOA7702_MAX_FEE_WEI"),
  },
  (file) => readFileSync(path.resolve(root, file), "utf8"),
  { chainId: 11155111, paymaster: sharedPaymaster, paymasterSignerKey: signerKey, globalDailyWei: wei("SPONSOR_BUDGET_GLOBAL_DAILY_WEI") },
);
if (!resolved.enabled) {
  log({ event: "level3-eoa7702-harness-disabled", problems: resolved.problems });
  process.exit(1);
}
const settings = resolved.settings;
const config = settings.config;

const url = env.LEVEL3_OPS_RPC_URL ?? env.SEPOLIA_RPC_URL ?? env.RPC_URL;
if (!url) throw new Error("no RPC configured");
const client = createPublicClient({ transport: http(url) });
if ((await client.getChainId()) !== config.chainId) throw new Error("CHAIN_MISMATCH");
const tokenDecimals = await client.readContract({ address: config.policyTemplate.token, abi: erc20Abi, functionName: "decimals" });

const local = env.DATABASE_URL ? null : await startLocalPostgres(env.LOCAL_PGLITE_DIR ?? ".pglite-dev");
const pool = new pg.Pool({ connectionString: env.DATABASE_URL ?? local?.databaseUrl, max: 1 });
await applySchema(pool, { reset: false });
const store = new PostgresEoa7702Store(pool, settings.budget);
const registry = new PostgresEoa7702Registry(pool);
const registryReads = createEoa7702RegistryReads(client);
const issuanceReads = createEoa7702IssuanceReads(client, registryReads);
const secretHex = env.LEVEL3_EOA7702_PLAN_TOKEN_SECRET;
const stableSecret = secretHex && /^[0-9a-fA-F]{64,}$/.test(secretHex) ? Buffer.from(secretHex, "hex") : null;
if (MODE === "sponsor" && stableSecret === null) throw new Error("LEVEL3_EOA7702_PLAN_TOKEN_SECRET (stable, >= 32 bytes hex) is required with --sponsor");
const planTokenSecret = stableSecret ?? randomBytes(32);
const issue = createEoa7702Issuer({ settings, registry, store, reads: issuanceReads, planTokenSecret, newPlanId: () => randomUUID(), log });
const reconcile = createEoa7702Reconciler({
  store,
  reads: createEoa7702ReconcileReads(client, issuanceReads),
  confirmations: BigInt(config.issuance.confirmations),
  log,
});
const signer = privateKeyToAccount(settings.paymasterSignerKey);
const limits: Eoa7702GateLimits = {
  validitySeconds: int("SPONSOR_PAYMASTER_VALIDITY_SECONDS", 600),
  paymasterVerificationGasLimit: BigInt(int("SPONSOR_PAYMASTER_VERIFICATION_GAS", 60_000)),
  maxStubsPerPlan: int("SPONSOR_MAX_STUBS_PER_PLAN", 40),
  maxOpCostWei: settings.maxFeeWei,
  maxPriorityFeeWei: wei("SPONSOR_MAX_PRIORITY_FEE_WEI") ?? 3_000_000_000n,
  baseFeeMultiplier: BigInt(int("SPONSOR_BASE_FEE_MULTIPLIER", 3)),
  maxPreVerificationGas: BigInt(int("SPONSOR_MAX_PRE_VERIFICATION_GAS", 200_000)),
  maxOpGas: BigInt(int("SPONSOR_MAX_OP_GAS", 2_500_000)),
  ratePerMinute: int("SPONSOR_RATE_PER_MINUTE", 60),
};

async function firstUpgradePvgException(file: string | undefined): Promise<Eoa7702FirstUpgradePvgException | undefined> {
  if (file === undefined) return undefined;
  const fixed = parseEoa7702FixedDeployment(JSON.parse(readFileSync(path.resolve(root, file), "utf8")));
  if (fixed.chainId !== config.chainId || fixed.generationId !== config.generationId) throw new Error("PVG_EXCEPTION_FIXED_FILE_MISMATCH");
  const entry = await registry.find(config.chainId, fixed.owner);
  if (
    entry === null ||
    entry.status !== "ACTIVE" ||
    entry.policyVersion !== fixed.policy.version ||
    getAddress(entry.spender) !== getAddress(fixed.spender) ||
    entry.policyHash.toLowerCase() !== fixed.policyHash.toLowerCase()
  )
    throw new Error("PVG_EXCEPTION_REGISTRY_MISMATCH");
  return { owner: fixed.owner, policyHash: fixed.policyHash, spender: fixed.spender, maxPreVerificationGas: EOA7702_FIRST_UPGRADE_PVG_CEILING };
}
const pvgException = await firstUpgradePvgException(values["first-upgrade-pvg-exception"]);
if (pvgException !== undefined)
  log({
    event: "level3-eoa7702-harness-pvg-exception",
    scope: "Sepolia T1 test exception; accepts a not-yet-explained bundler estimate premium; not a production default",
    owner: pvgException.owner,
    spender: pvgException.spender,
    policyHash: pvgException.policyHash,
    maxPreVerificationGas: pvgException.maxPreVerificationGas.toString(),
    otherwise: limits.maxPreVerificationGas.toString(),
  });
const SPONSOR_NAME =
  MODE === "sponsor" ? "SyncNode L3 Sepolia 测试 · 真实赞助（会上链）" : "SyncNode L3 Sepolia 测试 · DRY-RUN（最终代付会被拒绝）";
const gate = createEoa7702Gate({
  chainId: config.chainId,
  policyId: config.policyId,
  binding: config.binding,
  allowedSenders: settings.allowedSenders,
  tokens: config.tokens,
  store,
  chain: {
    latestBlock: async () => ({ timestamp: (await client.getBlock({ blockTag: "latest" })).timestamp }),
    baseFeePerGas: async () => {
      const fee = (await client.getBlock({ blockTag: "latest" })).baseFeePerGas;
      if (fee === null) throw new Error("NO_BASE_FEE");
      return fee;
    },
    getCode: (address) => client.getCode({ address }),
    pendingNonce: (address) => client.getTransactionCount({ address, blockTag: "pending" }),
    entryPointNonce: (sender, key) => client.readContract({ address: config.binding.entryPoint, abi: entryPoint07Abi, functionName: "getNonce", args: [sender, key] }),
    getStorageAt: (address, slot) => client.getStorageAt({ address, slot }),
  },
  signPaymasterHash: (hash) => (MODE === "sponsor" ? signer.signMessage({ message: { raw: hash } }) : Promise.reject(new Error("HARNESS_DRY_RUN"))),
  limits,
  ...(pvgException === undefined ? {} : { firstUpgradePvgException: pvgException }),
  sponsorName: SPONSOR_NAME,
  nowMs: () => Date.now(),
  log,
});

const SESSION_COOKIE = "eoa7702_session";
function sessionOf(req: IncomingMessage, res: ServerResponse): string {
  const cookie = (req.headers.cookie ?? "").split(";").map((part) => part.trim()).find((part) => part.startsWith(`${SESSION_COOKIE}=`));
  const value = cookie?.slice(SESSION_COOKIE.length + 1);
  if (value && /^[A-Za-z0-9_-]{32,}$/.test(value)) return value;
  const fresh = randomBytes(32).toString("base64url");
  res.setHeader("Set-Cookie", `${SESSION_COOKIE}=${fresh}; HttpOnly; SameSite=Strict; Path=/`);
  return fresh;
}

function json(res: ServerResponse, status: number, body: unknown): void {
  res.writeHead(status, { "Content-Type": "application/json", "Cache-Control": "no-store" });
  res.end(JSON.stringify(body, (_key, value: unknown) => (typeof value === "bigint" ? value.toString() : value)));
}

async function body(req: IncomingMessage): Promise<unknown> {
  return JSON.parse(await readRequestText(req));
}

function summary(record: Eoa7702Record) {
  const p = record.plan;
  return {
    planId: p.planId,
    planHash: p.planHash,
    state: record.state,
    owner: p.owner,
    policyOwner: p.policy.owner,
    spender: p.spender,
    token: p.policy.token,
    lifetimeBudget: p.policy.lifetimeBudget,
    maxPerOperation: p.policy.maxPerOperation,
    maxPerDay: p.policy.maxPerDay,
    treasury: p.policy.treasury,
    operator: p.policy.operator,
    guardian: p.policy.guardian,
    permit2Expiration: p.permit2Expiration,
    expiresAt: p.expiresAt,
    delegateImplementation: p.binding.delegateImplementation,
    paymaster: p.binding.paymaster,
    calls: p.calls.map((call) => ({ to: call.to, value: "0x0", data: call.data })),
    delegationAtReserve: record.delegationAtReserve ?? null,
    userOpHash: record.userOpHash ?? null,
    txHash: record.txHash ?? null,
    verificationErrorCode: record.verificationErrorCode ?? null,
  };
}

/** Public numeric fields of a paymaster request's UserOperation; never the context (planToken) or signatures. */
function gasProfile(rpc: unknown): Record<string, unknown> | null {
  if (typeof rpc !== "object" || rpc === null || !("params" in rpc) || !Array.isArray(rpc.params)) return null;
  const op: unknown = rpc.params[0];
  if (typeof op !== "object" || op === null) return null;
  const field = (name: string): string | null => {
    const value: unknown = name in op ? Reflect.get(op, name) : undefined;
    return typeof value === "string" && /^0x[0-9a-fA-F]+$/.test(value) ? BigInt(value).toString() : null;
  };
  const auth: unknown = "eip7702Auth" in op ? Reflect.get(op, "eip7702Auth") : undefined;
  const authField = (name: string): unknown => (typeof auth === "object" && auth !== null && name in auth ? Reflect.get(auth, name) : null);
  return {
    sender: "sender" in op ? Reflect.get(op, "sender") : null,
    nonce: field("nonce"),
    preVerificationGas: field("preVerificationGas"),
    verificationGasLimit: field("verificationGasLimit"),
    callGasLimit: field("callGasLimit"),
    paymasterVerificationGasLimit: field("paymasterVerificationGasLimit"),
    paymasterPostOpGasLimit: field("paymasterPostOpGasLimit"),
    maxFeePerGas: field("maxFeePerGas"),
    maxPriorityFeePerGas: field("maxPriorityFeePerGas"),
    eip7702AuthPresent: auth !== undefined && auth !== null,
    eip7702AuthAddress: authField("address"),
    eip7702AuthChainId: authField("chainId"),
    eip7702AuthNonce: authField("nonce"),
  };
}

const GAS_FIELDS = [
  "nonce",
  "callGasLimit",
  "verificationGasLimit",
  "preVerificationGas",
  "maxFeePerGas",
  "maxPriorityFeePerGas",
  "paymasterVerificationGasLimit",
  "paymasterPostOpGasLimit",
] as const;

/**
 * Read-only diagnosis of a final paymaster request, produced before any refusal: raw and decimal gas
 * and fee fields, byte sizes of the variable fields, the authorization's public fields and its check
 * against the design rules, the maximum sponsor cost by the gate's formula and every limit it breaks.
 * No reservation, no signer; signatures and the context (planToken) are never recorded.
 */
async function finalDiagnostics(rpc: unknown): Promise<Record<string, unknown>> {
  if (typeof rpc !== "object" || rpc === null || !("params" in rpc) || !Array.isArray(rpc.params)) return { error: "MALFORMED_REQUEST" };
  const raw: unknown = rpc.params[0];
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) return { error: "MALFORMED_USER_OPERATION" };
  const { eip7702Auth: rawAuthorization, ...rest }: Record<string, unknown> = { ...raw };
  const fields = Object.fromEntries(
    GAS_FIELDS.map((name) => {
      const value = rest[name];
      return [name, typeof value === "string" && /^0x[0-9a-fA-F]+$/.test(value) ? { hex: value, decimal: BigInt(value).toString() } : { hex: null, decimal: null }];
    }),
  );
  const byteLength = (value: unknown): number | null => (typeof value === "string" && /^0x([0-9a-fA-F]{2})*$/.test(value) ? (value.length - 2) / 2 : null);
  const sizes = {
    callDataBytes: byteLength(rest.callData),
    signatureBytes: byteLength(rest.signature),
    paymasterDataBytes: byteLength(rest.paymasterData),
    factoryPresent: rest.factory !== undefined && rest.factory !== null,
    paymaster: typeof rest.paymaster === "string" ? rest.paymaster : null,
  };

  let authorization: Record<string, unknown> = { present: false };
  const sender = typeof rest.sender === "string" && isAddress(rest.sender) ? getAddress(rest.sender) : null;
  if (rawAuthorization !== undefined && rawAuthorization !== null) {
    const parsedAuthorization = parseEoa7702Authorization(rawAuthorization);
    if (!parsedAuthorization.ok) {
      authorization = { present: true, parse: parsedAuthorization.code };
    } else {
      const a = parsedAuthorization.authorization;
      const pendingNonce = sender === null ? null : await client.getTransactionCount({ address: sender, blockTag: "pending" });
      const check =
        sender === null || pendingNonce === null
          ? { ok: false, code: "SENDER_MALFORMED" }
          : await verifyEoa7702Authorization({ authorization: a, sender, implementation: config.binding.delegateImplementation, chainId: config.chainId, pendingNonce });
      authorization = {
        present: true,
        address: a.address,
        expectedAddress: config.binding.delegateImplementation,
        chainId: a.chainId,
        nonce: a.nonce,
        senderPendingNonce: pendingNonce,
        check: check.ok ? "OK" : check.code,
      };
    }
  }

  const parsed = parseUserOperation(rest);
  if (!parsed.ok) return { fields, sizes, authorization, parse: parsed.code };
  const op = signableUserOperation(parsed.userOp);
  if (op === null) return { fields, sizes, authorization, parse: "GAS_FIELDS_REQUIRED" };
  const block = await client.getBlock({ blockTag: "latest" });
  const baseFee = block.baseFeePerGas ?? 0n;
  const totalGas = op.preVerificationGas + op.verificationGasLimit + op.callGasLimit + op.paymasterVerificationGasLimit + op.paymasterPostOpGasLimit;
  const cost = maxUserOperationCost(op);
  return {
    fields,
    sizes,
    authorization,
    cost: {
      formula: "(preVerificationGas + verificationGasLimit + callGasLimit + paymasterVerificationGasLimit + paymasterPostOpGasLimit) * maxFeePerGas",
      totalGas: totalGas.toString(),
      maxCostWei: cost.toString(),
      maxCostEth: formatEther(cost),
      capWei: limits.maxOpCostWei.toString(),
    },
    baseFeePerGas: baseFee.toString(),
    blockNumber: block.number.toString(),
    limits: {
      maxPreVerificationGas: limits.maxPreVerificationGas.toString(),
      maxOpGas: limits.maxOpGas.toString(),
      maxPriorityFeeWei: limits.maxPriorityFeeWei.toString(),
      baseFeeMultiplier: limits.baseFeeMultiplier.toString(),
      paymasterVerificationGasLimit: limits.paymasterVerificationGasLimit.toString(),
    },
    wouldRefuse: eoa7702GasLimitRefusals(op, limits, baseFee),
    authorizationRequiredForUndelegated: authorization.present !== true,
  };
}

function errorCode(error: unknown): string {
  return error instanceof Error && /^[A-Z][A-Z0-9_:]{2,63}$/.test(error.message) ? error.message : "REQUEST_FAILED";
}

const page = path.join(root, "scripts", "level3-eoa7702-e2e.html");
const diagnosticsDir = path.join(root, "work", "level3-eoa7702-t1");
const server = createServer(async (req, res) => {
  const route = new URL(req.url ?? "/", "http://127.0.0.1").pathname;
  try {
    if (route === "/paymaster") {
      res.setHeader("Access-Control-Allow-Origin", "*");
      res.setHeader("Access-Control-Allow-Methods", "POST, OPTIONS");
      res.setHeader("Access-Control-Allow-Headers", "content-type");
      if (req.method === "OPTIONS") return void res.writeHead(204).end();
      if (req.method !== "POST") return void res.writeHead(405).end();
      const reply = await handlePaymasterRequest(
        {
          gate,
          newRequestId: () => randomUUID(),
          log,
          beforeGate: async (rpc, method, requestId) => {
            log({ event: "level3-eoa7702-harness-paymaster-request", requestId, method, mode: MODE, op: gasProfile(rpc) });
            if (method !== "pm_getPaymasterData") return undefined;
            let diagnostic: Record<string, unknown>;
            try {
              diagnostic = await finalDiagnostics(rpc);
            } catch (error) {
              diagnostic = { error: errorCode(error), ...describeRequestError(error) };
            }
            const record = { at: new Date().toISOString(), requestId, mode: MODE, scope: "read-only diagnosis before any refusal; no reservation, no signer", ...diagnostic };
            mkdirSync(diagnosticsDir, { recursive: true });
            const file = path.join(diagnosticsDir, `final-request-${record.at.replace(/[:.]/g, "-")}.json`);
            writeFileSync(file, JSON.stringify(record, null, 2));
            log({ event: "level3-eoa7702-harness-final-diagnostic", requestId, file: path.relative(root, file), ...diagnostic });
            if (MODE !== "dry-run") return undefined;
            log({ event: "level3-eoa7702-harness-dry-run-refused", requestId, method });
            const id = typeof rpc === "object" && rpc !== null && "id" in rpc ? rpc.id : null;
            return { status: 200, body: { jsonrpc: "2.0", id, error: { code: -32602, message: "HARNESS_DRY_RUN", data: { reason: "HARNESS_DRY_RUN" } } } };
          },
        },
        () => readRequestText(req),
      );
      return json(res, reply.status, reply.body);
    }
    if (req.method === "GET" && route === "/") {
      res.writeHead(200, { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" });
      return void res.end(readFileSync(page));
    }
    if (req.method === "GET" && route === "/api/info") {
      return json(res, 200, {
        mode: MODE,
        sponsorName: SPONSOR_NAME,
        chainId: config.chainId,
        generationId: config.generationId,
        paymaster: config.binding.paymaster,
        delegateImplementation: config.binding.delegateImplementation,
        token: config.policyTemplate.token,
        tokenDecimals,
        dailyBudgetWei: settings.budget.dailyWei,
        maxFeeWei: settings.maxFeeWei,
        allowedSenders: [...settings.allowedSenders],
        maxPreVerificationGas: limits.maxPreVerificationGas,
        firstUpgradePvgException:
          pvgException === undefined ? null : { owner: pvgException.owner, spender: pvgException.spender, maxPreVerificationGas: pvgException.maxPreVerificationGas },
      });
    }
    if (req.method === "POST" && route === "/api/plan") {
      const sessionId = sessionOf(req, res);
      const input = await body(req);
      const owner = typeof input === "object" && input !== null && "owner" in input ? input.owner : null;
      if (typeof owner !== "string" || !isAddress(owner)) return json(res, 400, { error: "OWNER_REQUIRED" });
      const issued = await issue({ owner, sessionId });
      return json(res, 200, { ...summary(issued.record), planToken: issued.planToken, reused: issued.reused });
    }
    if (req.method === "GET" && (route === "/api/status" || route === "/api/snapshot")) {
      const planId = new URL(req.url ?? "/", "http://127.0.0.1").searchParams.get("planId") ?? "";
      if (!/^[0-9a-f-]{36}$/.test(planId)) return json(res, 400, { error: "PLAN_ID_REQUIRED" });
      if (route === "/api/status") return json(res, 200, summary(await reconcile(planId)));
      const record = await store.get(planId);
      const p = record.plan;
      const snapshot = await readEoa7702Snapshot(client, {
        owner: p.owner,
        token: p.policy.token,
        permit2: p.binding.permit2,
        spender: p.spender,
        entryPoint: p.binding.entryPoint,
        delegateImplementation: p.binding.delegateImplementation,
      });
      return json(res, 200, snapshot);
    }
    return void res.writeHead(404).end();
  } catch (error) {
    const code = errorCode(error);
    log({ event: "level3-eoa7702-harness-error", route, code, ...describeRequestError(error) });
    return json(res, 400, { error: code });
  }
});

const port = Number(values.port);
server.listen(port, "127.0.0.1", () => {
  log({
    event: "level3-eoa7702-harness-listening",
    url: `http://127.0.0.1:${port}/`,
    mode: MODE,
    warning: MODE === "sponsor" ? "final paymaster signatures are ENABLED: a wallet can submit real Sepolia transactions" : "dry-run: final paymaster requests are refused",
  });
});
for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.once(signal, () => {
    server.close(() => {
      void pool.end().then(() => local?.close()).finally(() => process.exit(0));
    });
  });
}
