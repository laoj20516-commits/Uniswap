/**
 * Sepolia acceptance run for the one-authorization path: a fresh code-less owner with 0 ETH signs
 * exactly one EIP-7702 authorization to a Bounded7702Delegate policy; the API relayer sends it
 * with `bootstrap()` as one type-4 transaction (ERC-20 approve(Permit2) + Permit2.approve(spender)
 * + activatePermit2Allowance); the worker then pulls twice through Permit2.transferFrom.
 *
 * Proves: owner signatures before the pulls = 1 (the authorization), PermitSingle = 0, EIP-2612 = 0,
 * UserOperations = 0; state before (allowances 0, pullSource NONE, lifetimeBudget 0) and after
 * (Permit2 amount == policy, expiration == block time + TTL, nonce 0, pullSource PERMIT2,
 * lifetimeBudget == policy); the transaction's logs (Permit2.Approval, AuthorizationActivated,
 * Bootstrapped, no Permit2.Permit); forged / cross-chain authorizations and replays refused
 * without broadcasting; the relayer cannot move the owner's tokens; the owner's signed revocation
 * relayed by the backend; owner ETH 0 throughout.
 *
 * Needs DELEGATE_FACTORY_ADDRESS (npm run deploy:delegate-factory) and SPENDER_ADDRESS with
 * `activatePermit2Allowance`. DEPLOYER_PRIVATE_KEY mints the plain test token (E2E_PLAIN_TOKEN) and
 * tops up the API relayer if it is short; the owner never receives ETH.
 *
 *   npm run e2e:sepolia:delegate
 */
import "dotenv/config";
import assert from "node:assert/strict";
import {
  createPublicClient,
  createWalletClient,
  encodeFunctionData,
  erc20Abi,
  getAddress,
  http,
  keccak256,
  parseAbi,
  parseEther,
  parseEventLogs,
  toHex,
  type Address,
  type Hex,
  type LocalAccount,
  type SignedAuthorization,
} from "viem";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { sepolia } from "viem/chains";
import { recoverAuthorizationAddress } from "viem/utils";
import { z } from "zod";
import { startLocalPostgres } from "./pglite.js";

const PLAIN_TOKEN = getAddress(process.env.E2E_PLAIN_TOKEN ?? "0x4FeDF126D6fED24fd21D705592216334711a679B");
const ONE = 1_000_000n;
const BUDGET = 2n * ONE;
const RELAYER_FLOOR = parseEther("0.01");
const RELAYER_TOP_UP = parseEther("0.02");

const plainTokenAbi = parseAbi([
  "function MINTER() view returns (address)",
  "function mint(address to,uint256 amount)",
  "function transfer(address to,uint256 amount) returns (bool)",
]);
const permit2EventsAbi = parseAbi([
  "event Approval(address indexed owner, address indexed token, address indexed spender, uint160 amount, uint48 expiration)",
  "event Permit(address indexed owner, address indexed token, address indexed spender, uint160 amount, uint48 expiration, uint48 nonce)",
  "event Lockdown(address indexed owner, address token, address spender)",
]);
const spenderEventsAbi = parseAbi([
  "event AuthorizationActivated(address indexed owner, address indexed token, uint8 source, uint160 signedAmount, uint160 grantedAmount, uint48 expiration, uint160 approvedCap)",
]);
const PULL_SOURCE_PERMIT2 = 1;

function envKey(name: string): Hex {
  const value = process.env[name]?.trim().replace(/^0x/, "");
  if (!value || !/^[0-9a-fA-F]{64}$/.test(value)) throw new Error(`${name} must be a 32-byte hex private key`);
  return `0x${value}`;
}
function envRequired(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`Missing environment variable: ${name}`);
  return value;
}
const redact = (text: string) =>
  text.replace(/\/v[23]\/[0-9a-zA-Z_-]{20,}/g, "/v?/<redacted>").replace(/(api[_-]?key=)[^&\s]+/gi, "$1<redacted>");

envRequired("DELEGATE_FACTORY_ADDRESS");
const rpcUrl = envRequired("RPC_URL");
const transport = http(rpcUrl);
const publicClient = createPublicClient({ chain: sepolia, transport });
const funder = privateKeyToAccount(envKey("DEPLOYER_PRIVATE_KEY"));
const funderWallet = createWalletClient({ account: funder, chain: sepolia, transport });

/** Every signature asked of the owner, by kind. */
const ownerSignatures = { authorizations: 0, typedData: [] as string[], messages: 0, transactions: 0 };
const ownerKey = privateKeyToAccount(generatePrivateKey());
const signOwnerAuthorization = async (
  parameters: Parameters<typeof ownerKey.signAuthorization>[0],
): Promise<SignedAuthorization> => {
  ownerSignatures.authorizations += 1;
  return ownerKey.signAuthorization(parameters);
};
const ownerAccount: LocalAccount = {
  ...ownerKey,
  signAuthorization: signOwnerAuthorization,
  signTypedData: async (parameters) => {
    ownerSignatures.typedData.push(String(parameters.primaryType));
    return ownerKey.signTypedData(parameters);
  },
  signMessage: async (parameters) => {
    ownerSignatures.messages += 1;
    return ownerKey.signMessage(parameters);
  },
  signTransaction: async (transaction, options) => {
    ownerSignatures.transactions += 1;
    return ownerKey.signTransaction(transaction, options);
  },
};
const owner = ownerAccount.address;
const stranger = privateKeyToAccount(generatePrivateKey());

const results: Array<{ step: string; detail: string }> = [];
async function step(name: string, run: () => Promise<string>): Promise<void> {
  process.stdout.write(`- ${name} ... `);
  const detail = redact(await run());
  results.push({ step: name, detail });
  console.log(`ok (${detail})`);
}
async function mined(hash: Hex, label: string): Promise<void> {
  const receipt = await publicClient.waitForTransactionReceipt({ hash });
  assert.equal(receipt.status, "success", `${label} ${hash} reverted`);
}

process.env.TOKENS = PLAIN_TOKEN;
process.env.DELEGATE_AMOUNT_TIERS = process.env.DELEGATE_AMOUNT_TIERS ?? `${ONE},${BUDGET},${5n * ONE}`;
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
const { readSpenderPullState } = await import("../src/permit2/client.js");
const { boundedSpenderAbi, bounded7702DelegateAbi } = await import("../src/relayer/abi.js");
const { delegationDesignator } = await import("../src/gas/eip7702.js");
const { delegateRevokeTypedData } = await import("../src/onboarding/delegate7702.js");

const spender = config.spenderAddress;
const permit2 = config.permit2Address;
const treasury = config.treasuryAddress;
const runtime = createRuntime(config, config.relayerPrivateKey);
const delegateRelayer = runtime.delegateRelayer;
if (!delegateRelayer) throw new Error("DELEGATE_FACTORY_ADDRESS did not enable the delegate relayer");
await applySchema(runtime.store.pool, { reset: true });
const workerKey = resolveWorkerRelayerKey(config.relayerPrivateKey, config.workerRelayerPrivateKey);
const workerRelayer = new Permit2Relayer({ rpc: config.rpc, privateKey: workerKey, chainId: config.chainId, spender, permit2 });
const worker = new ExecutionWorker(runtime.queue, new UnifiedExecutor(runtime.store, workerRelayer), {
  leaseMs: 10 * 60_000,
  onError: (error, job) => console.error("  [worker]", job?.operationId ?? "", error instanceof Error ? error.message : error),
});

const server = createApp(config, runtime, publicClient).listen(0, "127.0.0.1");
const requestedPaths: string[] = [];
server.on("request", (req) => requestedPaths.push(req.url ?? ""));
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

const assertNoEth = async (address: Address) =>
  assert.equal(await publicClient.getBalance({ address }), 0n, `${address} must hold no ETH`);
const relayerNonce = () => publicClient.getTransactionCount({ address: delegateRelayer.address, blockTag: "pending" });
const opId = (label: string): Hex => keccak256(toHex(`syncnode-e2e-delegate:${Date.now()}:${label}`));
const logsFrom = <T extends { address: Address }>(logs: readonly T[], contract: Address): T[] =>
  logs.filter((log) => getAddress(log.address) === contract);

async function snapshot() {
  const [state, erc20ToPermit2, lifetimeBudget] = await Promise.all([
    readSpenderPullState({ client: publicClient, permit2, spender, owner, token: PLAIN_TOKEN }),
    publicClient.readContract({ address: PLAIN_TOKEN, abi: erc20Abi, functionName: "allowance", args: [owner, permit2] }),
    publicClient.readContract({ address: spender, abi: boundedSpenderAbi, functionName: "lifetimeBudget", args: [owner, PLAIN_TOKEN] }),
  ]);
  return { ...state, erc20ToPermit2, lifetimeBudget };
}

const authorizationJson = (authorization: SignedAuthorization) => ({
  chainId: authorization.chainId,
  address: authorization.address,
  nonce: authorization.nonce,
  r: authorization.r,
  s: authorization.s,
  yParity: authorization.yParity ?? 0,
});

const policySchema = z.object({
  permit2: z.string(),
  spender: z.string(),
  token: z.string(),
  relayer: z.string(),
  amount: z.string(),
  permit2Ttl: z.number(),
  bootstrapDeadline: z.number(),
});
const planSchema = z.object({
  policy: policySchema,
  delegate: z.string(),
  authorization: z.object({ chainId: z.number(), address: z.string(), nonce: z.number() }),
  disclosure: z.object({
    token: z.string(),
    permit2: z.string(),
    spender: z.string(),
    delegate: z.string(),
    treasury: z.string(),
    total: z.string(),
    maxPerPull: z.string(),
    maxPerDay: z.string(),
    permit2ValidForSeconds: z.number(),
    statement: z.string(),
  }),
});

async function workerPull(label: string): Promise<string> {
  const treasuryBefore = await publicClient.readContract({ address: PLAIN_TOKEN, abi: erc20Abi, functionName: "balanceOf", args: [treasury] });
  const op = opId(label);
  const queued = await api("POST", "/api/execution-jobs", {
    internal: true,
    body: { operationId: op, owner, token: PLAIN_TOKEN, amount: ONE.toString() },
  });
  assert.equal(queued.status, 202, JSON.stringify(queued.body));
  while ((await worker.runOnce()) > 0) {
    /* drain */
  }
  const job = z
    .object({ state: z.string(), lastStatus: z.string().nullable() })
    .parse((await api("GET", `/api/execution-jobs/${op}`, { internal: true })).body);
  if (label.endsWith("3")) {
    assert.equal(job.state, "DEAD", JSON.stringify(job));
    assert.equal((await runtime.store.getExecution(op))?.txHash ?? null, null, "nothing may be broadcast");
    return `DEAD / ${job.lastStatus}`;
  }
  assert.equal(job.state, "DONE", JSON.stringify(job));
  const treasuryAfter = await publicClient.readContract({ address: PLAIN_TOKEN, abi: erc20Abi, functionName: "balanceOf", args: [treasury] });
  assert.equal(treasuryAfter - treasuryBefore, ONE);
  const execution = await runtime.store.getExecution(op);
  assert.ok(execution?.txHash);
  return execution.txHash;
}

const runStartBlock = await publicClient.getBlockNumber();
try {
  await step("D0 mint to a fresh owner (0 ETH); relayer funded; nothing authorized yet", async () => {
    const minter = await publicClient.readContract({ address: PLAIN_TOKEN, abi: plainTokenAbi, functionName: "MINTER" });
    assert.equal(getAddress(minter), funder.address, "DEPLOYER_PRIVATE_KEY must be the plain token minter");
    await mined(await funderWallet.writeContract({ address: PLAIN_TOKEN, abi: plainTokenAbi, functionName: "mint", args: [owner, 5n * ONE] }), "mint");
    let topUp = "none";
    if ((await publicClient.getBalance({ address: delegateRelayer.address })) < RELAYER_FLOOR) {
      await mined(await funderWallet.sendTransaction({ to: delegateRelayer.address, value: RELAYER_TOP_UP }), "relayer top-up");
      topUp = `${RELAYER_TOP_UP} wei`;
    }
    await assertNoEth(owner);
    assert.equal(await publicClient.getCode({ address: owner }), undefined);
    const before = await snapshot();
    assert.equal(before.erc20ToPermit2, 0n);
    assert.equal(before.permit2Amount, 0n);
    assert.equal(Number(before.permit2Nonce), 0);
    assert.equal(before.source, "NONE");
    assert.equal(before.lifetimeBudget, 0n);
    return `owner=${owner} ETH=0 code=none; relayer=${delegateRelayer.address} top-up ${topUp}; before: allowances 0, pullSource NONE, lifetimeBudget 0`;
  });

  const planRes = await api("POST", "/api/onboarding/delegate-plan", {
    body: { owner, token: PLAIN_TOKEN, requiredAmount: BUDGET.toString() },
  });
  assert.equal(planRes.status, 200, JSON.stringify(planRes.body));
  const plan = planSchema.parse(planRes.body);
  const policyBody = plan.policy;
  const delegate = getAddress(plan.delegate);

  await step("D1 plan: policy delegate + disclosure of every term the wallet does not show", async () => {
    assert.equal(BigInt(policyBody.amount), BUDGET);
    assert.equal(getAddress(policyBody.relayer), delegateRelayer.address);
    assert.equal(getAddress(plan.authorization.address), delegate);
    assert.equal(plan.authorization.chainId, sepolia.id);
    assert.equal(plan.disclosure.total, BUDGET.toString());
    assert.equal(getAddress(plan.disclosure.treasury), treasury);
    assert.equal(getAddress(plan.disclosure.permit2), permit2);
    assert.equal(getAddress(plan.disclosure.spender), spender);
    assert.match(plan.disclosure.statement, /without asking you again/);
    const predicted = await publicClient.readContract({
      address: delegateRelayer.factory,
      abi: parseAbi([
        "function predict((address permit2,address spender,address token,address relayer,uint160 amount,uint48 permit2Ttl,uint48 bootstrapDeadline) policy) view returns (address)",
      ]),
      functionName: "predict",
      args: [
        {
          permit2: getAddress(policyBody.permit2),
          spender: getAddress(policyBody.spender),
          token: getAddress(policyBody.token),
          relayer: getAddress(policyBody.relayer),
          amount: BigInt(policyBody.amount),
          permit2Ttl: policyBody.permit2Ttl,
          bootstrapDeadline: policyBody.bootstrapDeadline,
        },
      ],
    });
    assert.equal(getAddress(predicted), delegate, "delegate address is the factory's CREATE2 address of the policy");
    return `delegate=${delegate} total=${plan.disclosure.total} perPull=${plan.disclosure.maxPerPull} perDay=${plan.disclosure.maxPerDay} ttl=${plan.disclosure.permit2ValidForSeconds}s deadline=${policyBody.bootstrapDeadline}`;
  });

  const bootstrap = (authorization?: SignedAuthorization) =>
    api("POST", "/api/onboarding/delegate-bootstrap", {
      internal: true,
      body: { owner, policy: policyBody, ...(authorization ? { authorization: authorizationJson(authorization) } : {}) },
    });

  await step("D2 forged and cross-chain authorizations → 401, nothing broadcast, owner not delegated", async () => {
    const nonceBefore = await relayerNonce();
    const forged = await stranger.signAuthorization({ chainId: sepolia.id, contractAddress: delegate, nonce: 0 });
    const crossChain = await ownerKey.signAuthorization({ chainId: 0, contractAddress: delegate, nonce: 0 });
    const a = await bootstrap(forged);
    const b = await bootstrap(crossChain);
    assert.equal(a.status, 401, JSON.stringify(a.body));
    assert.equal(b.status, 401, JSON.stringify(b.body));
    assert.equal(await relayerNonce(), nonceBefore);
    assert.equal(await publicClient.getCode({ address: owner }), undefined);
    return `forged: ${String(a.body.error)}; chainId 0: ${String(b.body.error)}`;
  });

  let bootstrapHash: Hex = "0x";
  await step("D3 success: ONE owner signature (EIP-7702 authorization) → one type-4 tx: delegate + bootstrap", async () => {
    const authorization = await signOwnerAuthorization({
      chainId: plan.authorization.chainId,
      contractAddress: delegate,
      nonce: plan.authorization.nonce,
    });
    const res = await bootstrap(authorization);
    assert.equal(res.status, 200, JSON.stringify(res.body));
    const result = z.object({ status: z.literal("CONFIRMED"), hash: z.string(), delegate: z.string() }).parse(res.body);
    bootstrapHash = `0x${result.hash.slice(2)}`;

    assert.equal(ownerSignatures.authorizations, 1, "exactly one owner signature");
    assert.deepEqual(ownerSignatures.typedData, [], "PermitSingle / EIP-2612 / any typed data: 0");
    assert.equal(ownerSignatures.messages + ownerSignatures.transactions, 0);

    const tx = await publicClient.getTransaction({ hash: bootstrapHash });
    assert.equal(tx.type, "eip7702");
    if (tx.type !== "eip7702") throw new Error("unreachable");
    assert.equal(getAddress(tx.from), delegateRelayer.address, "the relayer, not the owner, sent and paid");
    assert.equal(getAddress(tx.to ?? "0x"), owner);
    const signers = await Promise.all(tx.authorizationList.map((a) => recoverAuthorizationAddress({ authorization: a })));
    assert.deepEqual(signers.map((s) => getAddress(s)), [owner]);
    assert.equal(await publicClient.getCode({ address: owner }), delegationDesignator(delegate));

    const receipt = await publicClient.getTransactionReceipt({ hash: bootstrapHash });
    const block = await publicClient.getBlock({ blockNumber: receipt.blockNumber });
    const expiration = block.timestamp + BigInt(policyBody.permit2Ttl);
    const after = await snapshot();
    assert.equal(after.erc20ToPermit2, BUDGET);
    assert.equal(after.permit2Amount, BUDGET);
    assert.equal(after.permit2Expiration, expiration);
    assert.equal(Number(after.permit2Nonce), 0, "Permit2.approve consumes no permit nonce");
    assert.equal(after.source, "PERMIT2");
    assert.equal(after.lifetimeBudget, BUDGET);

    const approvals = parseEventLogs({ abi: permit2EventsAbi, logs: logsFrom(receipt.logs, permit2) }).filter(
      (e) => getAddress(e.args.owner) === owner,
    );
    assert.deepEqual(approvals.map((e) => e.eventName), ["Approval"], "Permit2.Approval only, no Permit2.Permit");
    const activations = parseEventLogs({ abi: spenderEventsAbi, logs: logsFrom(receipt.logs, spender) }).filter(
      (e) => getAddress(e.args.owner) === owner,
    );
    assert.equal(activations.length, 1);
    assert.equal(activations[0]?.args.source, PULL_SOURCE_PERMIT2);
    const bootstrapped = parseEventLogs({ abi: bounded7702DelegateAbi, eventName: "Bootstrapped", logs: logsFrom(receipt.logs, owner) });
    assert.equal(bootstrapped.length, 1);
    await assertNoEth(owner);
    return `tx=${bootstrapHash} type=eip7702 from=relayer authorization(owner)→${delegate}; owner signatures: authorization=1 typedData=0; ERC20→Permit2=${after.erc20ToPermit2} Permit2=${after.permit2Amount}@${after.permit2Expiration} nonce=0 source=PERMIT2 lifetimeBudget=${after.lifetimeBudget}; logs Approval+AuthorizationActivated+Bootstrapped, Permit=0; owner ETH=0`;
  });

  await step("D4 replay: bootstrap again → AlreadyBootstrapped() in simulation, nothing broadcast", async () => {
    const nonceBefore = await relayerNonce();
    const res = await bootstrap();
    assert.equal(res.status, 400, JSON.stringify(res.body));
    assert.equal(res.body.error, "Bootstrap rejected: AlreadyBootstrapped()");
    assert.equal(await relayerNonce(), nonceBefore);
    return `400 ${String(res.body.error)}`;
  });

  await step("D5 the relayer cannot move the owner's tokens through the delegated account", async () => {
    const transfer = encodeFunctionData({ abi: plainTokenAbi, functionName: "transfer", args: [delegateRelayer.address, 1n] });
    const execute = encodeFunctionData({
      abi: parseAbi(["function execute(address target,uint256 value,bytes data)"]),
      functionName: "execute",
      args: [PLAIN_TOKEN, 0n, transfer],
    });
    const refused: string[] = [];
    for (const data of [transfer, execute]) {
      await publicClient.call({ account: delegateRelayer.address, to: owner, data }).then(
        () => assert.fail("the delegate must not accept arbitrary calls"),
        () => refused.push(data.slice(0, 10)),
      );
    }
    return `refused selectors ${refused.join(", ")}`;
  });

  await step("D6 two worker pulls through Permit2.transferFrom; a third is refused without broadcasting", async () => {
    const first = await workerPull("pull-1");
    const second = await workerPull("pull-2");
    const third = await workerPull("pull-3");
    const state = await snapshot();
    assert.equal(Number(state.permit2Nonce), 0);
    assert.equal(state.remainingLifetime, 0n);
    await assertNoEth(owner);
    return `pulls=${first},${second}; third ${third}; Permit2 nonce 0; owner ETH=0`;
  });

  await step("D7 owner-signed revocation relayed by the backend: kill switch + lockdown; repeat is a no-op", async () => {
    const deadline = BigInt(Math.floor(Date.now() / 1000) + 600);
    const before = await snapshot();
    const signature = await ownerAccount.signTypedData(
      delegateRevokeTypedData({ owner, token: PLAIN_TOKEN, spender, chainId: config.chainId, deadline }),
    );
    const res = await api("POST", "/api/onboarding/delegate-revoke", {
      body: { owner, token: PLAIN_TOKEN, deadline: deadline.toString(), signature },
    });
    assert.equal(res.status, 200, JSON.stringify(res.body));
    const { hash } = z.object({ status: z.literal("CONFIRMED"), hash: z.string() }).parse(res.body);
    const receipt = await publicClient.getTransactionReceipt({ hash: `0x${hash.slice(2)}` });
    const lockdowns = parseEventLogs({ abi: permit2EventsAbi, eventName: "Lockdown", logs: logsFrom(receipt.logs, permit2) }).filter(
      (e) => getAddress(e.args.owner) === owner,
    );
    assert.equal(lockdowns.length, 1);
    const revoked = parseEventLogs({ abi: bounded7702DelegateAbi, eventName: "Revoked", logs: logsFrom(receipt.logs, owner) });
    assert.equal(revoked[0]?.args.byOwner, true);
    const after = await snapshot();
    assert.equal(after.tokenDisabled, true);
    assert.equal(after.permit2Amount, 0n);
    assert.equal(after.erc20ToPermit2, before.erc20ToPermit2, "ERC-20 approval to Permit2 untouched");
    const capacity = await api("GET", `/api/permit2/allowance?owner=${owner}&token=${PLAIN_TOKEN}`);
    assert.equal(String(capacity.body.pullableNow), "0");
    assert.equal(capacity.body.limitedBy, "tokenDisabled");
    const again = await api("POST", "/api/onboarding/delegate-revoke", {
      body: { owner, token: PLAIN_TOKEN, deadline: deadline.toString(), signature },
    });
    assert.equal(again.status, 200);
    assert.equal(again.body.status, "ALREADY_REVOKED");
    await assertNoEth(owner);
    return `tx=${hash} Lockdown + Revoked(byOwner); pullableNow=0 (tokenDisabled); repeat → ALREADY_REVOKED; owner ETH=0`;
  });

  await step("Z whole run: no Permit2.Permit for the owner; Permit2 activation routes never called", async () => {
    const permits = await publicClient.getLogs({
      address: permit2,
      event: permit2EventsAbi[1],
      args: { owner },
      fromBlock: runStartBlock,
    });
    assert.deepEqual(permits, []);
    assert.deepEqual(requestedPaths.filter((p) => p.startsWith("/api/permit2/activate")), []);
    assert.deepEqual(ownerSignatures.typedData, ["Revoke"], "the only typed data the owner signed is the revocation");
    return `Permit2.Permit since block ${runStartBlock}: 0; /api/permit2/activate*: 0; owner signatures: authorization=1 (setup) + Revoke=1 (revocation)`;
  });

  console.log(`\nE2E 7702 delegate passed: ${results.length} steps`);
} finally {
  server.close();
  await worker.stop();
  await runtime.store.pool.end();
  await postgres.close();
}
