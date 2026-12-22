/**
 * Sepolia end-to-end run for the dual-source BoundedSpender + Relayer:
 *
 *   1. EIP-2612 direct: the owner signs one permit to BoundedSpender, the relayer activates it and
 *      the worker pulls from the ERC-20 allowance (no Permit2); kill switch and approve(0) revoke it.
 *   2. The same owner then switches to Permit2 (own approve + signed PermitSingle); the frozen
 *      lifetime budget is shared, and Permit2.lockdown revokes that source.
 *
 * Onboarding is gas-free for the owner (step 1). The owner-sent transactions after it are the
 * on-chain revocation controls (`setTokenDisabled`, `approve(spender, 0)`, `Permit2.lockdown`,
 * which only `msg.sender == owner` can call) plus a contract-level source-switch check; they are
 * not an approval plan, and the backend never offers the owner a self-paid approval.
 *
 * Real chain, real Permit2, the HTTP API from createApp, the ExecutionWorker with its own relayer
 * key, and an in-memory PGlite database. Requires in .env: SPENDER_ADDRESS (a fresh BoundedSpender
 * for this owner/token — the lifetime budget is used up by one run), TOKENS (one EIP-2612 test
 * token), TREASURY_ADDRESS, RELAYER_PRIVATE_KEY, WORKER_RELAYER_PRIVATE_KEY, INTERNAL_API_KEY,
 * E2E_OWNER_PRIVATE_KEY (code-less EOA holding the token, 0 ETH is fine) and DEPLOYER_PRIVATE_KEY
 * (funds the owner's own revocation and Permit2 approval transactions). MAX_PER_PULL must be 1e6.
 *
 *   npm run e2e:sepolia
 */
import "dotenv/config";
import assert from "node:assert/strict";
import {
  createPublicClient,
  createWalletClient,
  erc20Abi,
  getAddress,
  http,
  keccak256,
  parseEther,
  toHex,
  type Address,
  type Hex,
} from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { sepolia } from "viem/chains";
import { z } from "zod";
import { startLocalPostgres } from "./pglite.js";

const postgres = await startLocalPostgres();
process.env.DATABASE_URL = postgres.databaseUrl;
process.env.DATABASE_POOL_MAX = "1";

const { config } = await import("../src/config.js");
const { createApp } = await import("../src/api/app.js");
const { createRuntime } = await import("../src/runtime.js");
const { applySchema } = await import("../src/db/migrate.js");
const { UnifiedExecutor } = await import("../src/executor.js");
const { ExecutionWorker } = await import("../src/jobs/worker.js");
const { Permit2Relayer } = await import("../src/relayer/permit2Relayer.js");
const { resolveWorkerRelayerKey } = await import("../src/relayer/workerKey.js");
const { boundedSpenderAbi } = await import("../src/relayer/abi.js");
const { allowanceTransferAbi, buildSetTokenDisabledCalldata } = await import("../src/permit2/client.js");
const { buildERC20Approval } = await import("../src/approval.js");
const { ERC2612_PERMIT_TYPES } = await import("../src/onboarding/erc2612.js");
const { PERMIT_SINGLE_TYPES, permit2Domain, toViemPermitSingle } = await import("../src/permit2/typedData.js");
const { REQUEST_LOCKDOWN_TYPES, requestLockdownMessage, syncNodeAuthDomain } = await import("../src/auth/eip712.js");

function envKey(name: string): Hex {
  const value = process.env[name]?.trim().replace(/^0x/, "");
  if (!value || !/^[0-9a-fA-F]{64}$/.test(value)) throw new Error(`${name} must be a 32-byte hex private key`);
  return `0x${value}`;
}

function singleToken(tokens: readonly Address[]): Address {
  const [only] = tokens;
  if (only === undefined || tokens.length !== 1) throw new Error("TOKENS must list exactly the E2E token");
  return only;
}
const token = singleToken(config.allowedTokens);
const spender = config.spenderAddress;
const permit2 = config.permit2Address;
const owner = privateKeyToAccount(envKey("E2E_OWNER_PRIVATE_KEY"));
const funder = privateKeyToAccount(envKey("DEPLOYER_PRIVATE_KEY"));
const transport = http(config.rpcUrl);
const publicClient = createPublicClient({ chain: sepolia, transport });
const ownerWallet = createWalletClient({ account: owner, chain: sepolia, transport });
const funderWallet = createWalletClient({ account: funder, chain: sepolia, transport });

const PERMIT_BUDGET = 2_500_000n;
const ONE = 1_000_000n;
const HALF = 500_000n;
const opId = (label: string): Hex => keccak256(toHex(`syncnode-e2e:${Date.now()}:${label}`));
const ops = { first: opId("first"), second: opId("second"), overBudget: opId("over-budget"), last: opId("last") };

const runtime = createRuntime(config, config.relayerPrivateKey);
await applySchema(runtime.store.pool, { reset: true });
const workerRelayer = new Permit2Relayer({
  rpc: config.rpc,
  privateKey: resolveWorkerRelayerKey(config.relayerPrivateKey, config.workerRelayerPrivateKey),
  chainId: config.chainId,
  spender,
  permit2,
});
const worker = new ExecutionWorker(runtime.queue, new UnifiedExecutor(runtime.store, workerRelayer), {
  leaseMs: 10 * 60_000,
  onError: (error, job) => console.error("  [worker]", job?.operationId ?? "", error),
});

const server = createApp(config, runtime, publicClient).listen(0, "127.0.0.1");
await new Promise<void>((resolve) => server.once("listening", () => resolve()));
const listening = server.address();
if (listening === null || typeof listening === "string") throw new Error("API did not bind a TCP port");
const baseUrl = `http://127.0.0.1:${listening.port}`;

const jsonObject = z.record(z.string(), z.unknown());
async function api(
  method: "GET" | "POST",
  path: string,
  options: { body?: unknown; internal?: boolean } = {},
): Promise<{ status: number; body: Record<string, unknown> }> {
  const headers: Record<string, string> = { "content-type": "application/json" };
  if (options.internal) headers["x-internal-api-key"] = config.internalApiKey;
  const response = await fetch(`${baseUrl}${path}`, {
    method,
    headers,
    ...(options.body === undefined ? {} : { body: JSON.stringify(options.body) }),
  });
  return { status: response.status, body: jsonObject.parse(await response.json()) };
}

const results: Array<{ step: string; detail: string }> = [];
async function step(name: string, run: () => Promise<string>): Promise<void> {
  process.stdout.write(`- ${name} ... `);
  const detail = await run();
  results.push({ step: name, detail });
  console.log(`ok (${detail})`);
}

const balanceOf = (account: Address) =>
  publicClient.readContract({ address: token, abi: erc20Abi, functionName: "balanceOf", args: [account] });
const pullState = async () => {
  const { body } = await api("GET", `/api/permit2/allowance?owner=${owner.address}&token=${token}`);
  return z
    .object({
      pullableNow: z.string(),
      limitedBy: z.string(),
      tokenDisabled: z.boolean(),
      source: z.string(),
      erc2612Direct: z.object({ allowance: z.string(), expiration: z.string() }),
    })
    .parse(body);
};
const allowanceTo = (spenderOrPermit2: Address) =>
  publicClient.readContract({
    address: token,
    abi: erc20Abi,
    functionName: "allowance",
    args: [owner.address, spenderOrPermit2],
  });
async function ownerSend(to: Address, data: Hex): Promise<Hex> {
  const hash = await ownerWallet.sendTransaction({ to, data });
  const receipt = await publicClient.waitForTransactionReceipt({ hash });
  assert.equal(receipt.status, "success", `owner tx ${hash} reverted`);
  return hash;
}
async function signAndActivate(amount: bigint): Promise<string> {
  const [, , nonce] = await publicClient.readContract({
    address: permit2,
    abi: allowanceTransferAbi,
    functionName: "allowance",
    args: [owner.address, token, spender],
  });
  const now = BigInt(Math.floor(Date.now() / 1000));
  const permit = {
    details: { token, amount, expiration: now + 30n * 86_400n, nonce: BigInt(nonce) },
    spender,
    sigDeadline: now + 1_800n,
  };
  const signature = await owner.signTypedData({
    domain: permit2Domain(config.chainId, permit2),
    types: PERMIT_SINGLE_TYPES,
    primaryType: "PermitSingle",
    message: toViemPermitSingle(permit),
  });
  const res = await api("POST", "/api/permit2/activate", {
    internal: true,
    body: {
      owner: owner.address,
      signature,
      permit: {
        details: {
          token,
          amount: amount.toString(),
          expiration: permit.details.expiration.toString(),
          nonce: permit.details.nonce.toString(),
        },
        spender,
        sigDeadline: permit.sigDeadline.toString(),
      },
    },
  });
  assert.equal(res.status, 200, JSON.stringify(res.body));
  assert.equal(res.body.status, "success");
  return String(res.body.hash);
}
const executionBody = (operationId: Hex, amount: bigint) => ({
  operationId,
  owner: owner.address,
  token,
  amount: amount.toString(),
});
async function drainWorker(): Promise<void> {
  while ((await worker.runOnce()) > 0) {
    /* keep draining until no job is due */
  }
}
const jobState = async (operationId: Hex) =>
  z
    .object({ state: z.string(), lastStatus: z.string().nullable(), lastError: z.string().nullable() })
    .parse((await api("GET", `/api/execution-jobs/${operationId}`, { internal: true })).body);

try {
  const treasuryBefore = await balanceOf(config.treasuryAddress);
  const ownerTokenBefore = await balanceOf(owner.address);

  await step("on-chain configuration matches .env", async () => {
    const read = { address: spender, abi: boundedSpenderAbi } as const;
    assert.equal(getAddress(await publicClient.readContract({ ...read, functionName: "PERMIT2" })), permit2);
    assert.equal(
      getAddress(await publicClient.readContract({ ...read, functionName: "TREASURY" })),
      config.treasuryAddress,
    );
    assert.equal(await runtime.relayer.isOperator(), true, "API relayer is not an operator");
    assert.equal(await workerRelayer.isOperator(), true, "worker relayer is not an operator");
    assert.notEqual(runtime.relayer.operatorAddress, workerRelayer.operatorAddress);
    assert.equal(await publicClient.getCode({ address: owner.address }), undefined, "owner must be code-less");
    assert.ok(ownerTokenBefore >= PERMIT_BUDGET, "owner lacks test tokens");
    return `api=${runtime.relayer.operatorAddress} worker=${workerRelayer.operatorAddress}`;
  });

  await step("typed-data endpoint states the standing authorization", async () => {
    const { body } = await api("GET", "/api/auth/typed-data");
    assert.match(String(body.authorization), /standing authorization/);
    return "authorization note present";
  });

  let ownerEthBeforeGasless = 0n;
  await step("EIP-2612 direct: plan to BoundedSpender, owner signs once, relayer activates", async () => {
    ownerEthBeforeGasless = await publicClient.getBalance({ address: owner.address });
    const planRes = await api("POST", "/api/onboarding/approval-plan", {
      body: {
        owner: owner.address,
        token,
        requiredAmount: PERMIT_BUDGET.toString(),
        wallet: { supports4337: false, supports7702: false },
      },
    });
    assert.equal(planRes.status, 200, JSON.stringify(planRes.body));
    const plan = z
      .object({
        strategy: z.literal("EIP2612_PERMIT"),
        authorization: z.literal("ERC2612_DIRECT"),
        sponsored: z.literal(true),
        typedData: z.object({
          domain: z.object({
            name: z.string(),
            version: z.string(),
            chainId: z.number(),
            verifyingContract: z.string(),
          }),
          message: z.object({ spender: z.string(), value: z.string(), nonce: z.string(), deadline: z.string() }),
        }),
      })
      .parse(planRes.body.plan);
    assert.equal(getAddress(plan.typedData.message.spender), spender);
    const message = {
      owner: owner.address,
      spender,
      value: BigInt(plan.typedData.message.value),
      nonce: BigInt(plan.typedData.message.nonce),
      deadline: BigInt(plan.typedData.message.deadline),
    };
    const signature = await owner.signTypedData({
      domain: { ...plan.typedData.domain, verifyingContract: getAddress(plan.typedData.domain.verifyingContract) },
      types: ERC2612_PERMIT_TYPES,
      primaryType: "Permit",
      message,
    });
    const relayBody = {
      owner: owner.address,
      token,
      value: message.value.toString(),
      deadline: message.deadline.toString(),
      signature,
    };
    const unauthenticated = await api("POST", "/api/onboarding/erc2612-permit", { body: relayBody });
    assert.equal(unauthenticated.status, 401, "relay must require INTERNAL_API_KEY");
    const relayed = await api("POST", "/api/onboarding/erc2612-permit", { internal: true, body: relayBody });
    assert.equal(relayed.status, 200, JSON.stringify(relayed.body));
    assert.equal(relayed.body.status, "CONFIRMED");
    assert.equal(await allowanceTo(spender), PERMIT_BUDGET);
    assert.equal(await allowanceTo(permit2), 0n, "the direct path never touches Permit2");
    assert.equal(await publicClient.getBalance({ address: owner.address }), ownerEthBeforeGasless);
    const state = await pullState();
    assert.equal(state.source, "ERC20_ALLOWANCE");
    assert.equal(state.pullableNow, ONE.toString());
    assert.equal(state.limitedBy, "maxPerPull");
    return `activate=${String(relayed.body.hash)} owner ETH unchanged, expiry=${state.erc2612Direct.expiration}`;
  });

  await step("worker pulls two queued requests from the ERC-20 allowance with its own key", async () => {
    for (const operationId of [ops.first, ops.second]) {
      const res = await api("POST", "/api/execution-jobs", { internal: true, body: executionBody(operationId, ONE) });
      assert.equal(res.status, 202, JSON.stringify(res.body));
    }
    await drainWorker();
    for (const operationId of [ops.first, ops.second]) {
      const job = await jobState(operationId);
      assert.equal(job.state, "DONE", JSON.stringify(job));
      assert.equal(job.lastStatus, "CONFIRMED");
    }
    assert.equal((await balanceOf(config.treasuryAddress)) - treasuryBefore, 2n * ONE);
    assert.equal(await allowanceTo(spender), PERMIT_BUDGET - 2n * ONE);
    return "treasury +2.000000, no Permit2 signature";
  });

  await step("same operationId is idempotent; different fields are rejected", async () => {
    const again = await api("POST", "/api/execution-jobs", { internal: true, body: executionBody(ops.first, ONE) });
    assert.equal(again.status, 202);
    assert.equal(again.body.state, "DONE");
    await drainWorker();
    assert.equal((await balanceOf(config.treasuryAddress)) - treasuryBefore, 2n * ONE);
    const mismatch = await api("POST", "/api/execution", { internal: true, body: executionBody(ops.first, 2n) });
    assert.equal(mismatch.status, 409);
    assert.equal(mismatch.body.code, "REQUEST_MISMATCH");
    const unauthenticated = await api("POST", "/api/execution", { body: executionBody(opId("anon"), 1n) });
    assert.equal(unauthenticated.status, 401);
    return "no second pull, 409 on mismatch, 401 without key";
  });

  await step("pull above remaining lifetime budget is rejected without broadcasting", async () => {
    await api("POST", "/api/execution-jobs", { internal: true, body: executionBody(ops.overBudget, ONE) });
    await drainWorker();
    const job = await jobState(ops.overBudget);
    assert.equal(job.state, "DEAD", JSON.stringify(job));
    assert.equal(job.lastStatus, "REJECTED");
    assert.match(String(job.lastError), /capacity 500000/);
    return "DEAD / CAPACITY_EXCEEDED";
  });

  let disableData: Hex = "0x";
  let lockdownData: Hex = "0x";
  let revokeDirectData: Hex = "0x";
  await step("owner-signed lockdown request returns the revocation calldata for both sources", async () => {
    const deadline = Math.floor(Date.now() / 1000) + 600;
    const ownerSignature = await owner.signTypedData({
      domain: syncNodeAuthDomain(config.chainId, config.authVerifyingContract),
      types: REQUEST_LOCKDOWN_TYPES,
      primaryType: "RequestLockdownCalldata",
      message: requestLockdownMessage({ owner: owner.address, token, spender, chainId: config.chainId, deadline }),
    });
    const res = await api("POST", "/api/permit2/lockdown-calldata", {
      body: { owner: owner.address, token, deadline, ownerSignature },
    });
    assert.equal(res.status, 200, JSON.stringify(res.body));
    const call = z.object({ to: z.string(), data: z.string().regex(/^0x[0-9a-f]*$/) });
    const parsed = call.extend({ emergencyDisable: call, revokeErc2612Direct: call }).parse(res.body);
    assert.equal(getAddress(parsed.to), permit2);
    assert.equal(getAddress(parsed.emergencyDisable.to), spender);
    assert.equal(getAddress(parsed.revokeErc2612Direct.to), token);
    lockdownData = `0x${parsed.data.slice(2)}`;
    disableData = `0x${parsed.emergencyDisable.data.slice(2)}`;
    revokeDirectData = `0x${parsed.revokeErc2612Direct.data.slice(2)}`;
    const fundHash = await funderWallet.sendTransaction({ to: owner.address, value: parseEther("0.0008") });
    await publicClient.waitForTransactionReceipt({ hash: fundHash });
    return "owner funded 0.0008 ETH for its own revocation / approval txs";
  });

  await step("setTokenDisabled(true) blocks pulls while the ERC-20 allowance stays", async () => {
    const hash = await ownerSend(spender, disableData);
    const state = await pullState();
    assert.equal(state.tokenDisabled, true);
    assert.equal(state.limitedBy, "tokenDisabled");
    assert.equal(state.pullableNow, "0");
    assert.equal(await allowanceTo(spender), HALF);
    const res = await api("POST", "/api/execution", { internal: true, body: executionBody(ops.last, HALF) });
    assert.equal(res.status, 400, JSON.stringify(res.body));
    assert.equal(res.body.code, "TOKEN_DISABLED");
    return `tx=${hash}`;
  });

  await step("re-enable, then token.approve(spender, 0) revokes the EIP-2612 direct source", async () => {
    const enable = await ownerSend(spender, buildSetTokenDisabledCalldata(token, false));
    const revoke = await ownerSend(token, revokeDirectData);
    const state = await pullState();
    assert.equal(state.tokenDisabled, false);
    assert.equal(state.source, "ERC20_ALLOWANCE");
    assert.equal(state.limitedBy, "erc20Allowance");
    assert.equal(state.pullableNow, "0");
    const res = await api("POST", "/api/execution", { internal: true, body: executionBody(ops.last, HALF) });
    assert.equal(res.status, 400);
    assert.equal(res.body.code, "CAPACITY_EXCEEDED");
    return `enable=${enable} approve(0)=${revoke}`;
  });

  await step("switch to Permit2: owner approve + PermitSingle; shared frozen budget caps it; final pull", async () => {
    const approve = buildERC20Approval(token, permit2, PERMIT_BUDGET);
    const approveHash = await ownerSend(approve.to, approve.data);
    const hash = await signAndActivate(PERMIT_BUDGET);
    const state = await pullState();
    assert.equal(state.source, "PERMIT2");
    assert.equal(state.pullableNow, HALF.toString());
    assert.equal(state.limitedBy, "remainingLifetime");
    const res = await api("POST", "/api/execution", { internal: true, body: executionBody(ops.last, HALF) });
    assert.equal(res.status, 200, JSON.stringify(res.body));
    assert.equal(res.body.status, "CONFIRMED");
    return `approve(Permit2)=${approveHash} activate=${hash} pull=${String(res.body.transactionHash)}`;
  });

  await step("Permit2.lockdown zeroes the Permit2 source", async () => {
    const lockdown = await ownerSend(permit2, lockdownData);
    const state = await pullState();
    assert.equal(state.source, "PERMIT2");
    assert.equal(state.limitedBy, "permit2Allowance");
    assert.equal(state.pullableNow, "0");
    return `lockdown=${lockdown}`;
  });

  await step("final balances match the lifetime budget", async () => {
    const treasuryDelta = (await balanceOf(config.treasuryAddress)) - treasuryBefore;
    const ownerDelta = ownerTokenBefore - (await balanceOf(owner.address));
    assert.equal(treasuryDelta, PERMIT_BUDGET);
    assert.equal(ownerDelta, PERMIT_BUDGET);
    const remaining = await publicClient.readContract({
      address: spender,
      abi: boundedSpenderAbi,
      functionName: "remainingLifetime",
      args: [owner.address, token],
    });
    assert.equal(remaining, 0n);
    return `treasury +${treasuryDelta} owner -${ownerDelta} remainingLifetime=0`;
  });

  console.log(`\nE2E passed: ${results.length} steps on spender ${spender}, token ${token}`);
} finally {
  server.close();
  await worker.stop();
  await runtime.store.pool.end();
  await postgres.close();
}
