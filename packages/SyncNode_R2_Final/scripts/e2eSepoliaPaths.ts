/**
 * Sepolia on-chain run for the paths the main E2E does not cover:
 *
 *   A. Real Circle USDC (EIP-2612, domain "USDC"/"2"): the owner signs one permit whose spender is
 *      BoundedSpender; the relayer activates it (owner pays no gas) and pulls use the ERC-20
 *      allowance directly — no Permit2 signature or allowance at all.
 *   B. Token without EIP-2612 and a plain EOA (no ERC-4337 / EIP-7702): the owner would have to
 *      pay for approve(Permit2), so the plan is refused with 422 NO_SPONSORED_PATH. The sponsored
 *      non-EIP-2612 path (one Permit2 signature, several pulls, refusal past the budget) runs in
 *      `e2eSepoliaAaPaths.ts`.
 *   C. UNKNOWN executions keep their reservation:
 *      C1. pull broadcast, receipt wait times out → UNKNOWN; a second request is refused while it is
 *          in flight; reconcile settles it from the receipt.
 *      C2. pull signed but never reaches the network, and the relayer nonce is consumed by another
 *          tx → reconcile stays UNKNOWN (no nonce-only release) and the backend refuses a pull the
 *          chain itself would still allow.
 *
 * Owners are fresh keys generated per run (never printed); DEPLOYER_PRIVATE_KEY deploys the plain
 * test token and gives the USDC owner a little ETH for the A0 swap only. Requires `forge build`
 * (npm script does it).
 *
 *   npm run e2e:sepolia:paths
 */
import "dotenv/config";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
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
  toHex,
  type Address,
  type Hex,
  type PrivateKeyAccount,
} from "viem";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { sepolia } from "viem/chains";
import { z } from "zod";
import { startLocalPostgres } from "./pglite.js";

const USDC = getAddress("0x1c7D4B196Cb0C7B01d743Fbc6116a902379C7238");
const WETH = getAddress("0xfFf9976782d46CC05630D1f6eBAb18b2324d6B14");
const SWAP_ROUTER_02 = getAddress("0x3bFA4769FB09eefC5a80d6E87c3B9C650f7Ae48E");
const swapRouterAbi = parseAbi([
  "function exactInputSingle((address tokenIn,address tokenOut,uint24 fee,address recipient,uint256 amountIn,uint256 amountOutMinimum,uint160 sqrtPriceLimitX96) params) payable returns (uint256 amountOut)",
]);
const plainTokenAbi = parseAbi(["constructor(address minter)", "function mint(address to,uint256 amount)"]);

const ONE = 1_000_000n;
const USDC_BUDGET = 3n * ONE;
const PLAIN_BUDGET = 3n * ONE;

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

const rpcUrl = envRequired("RPC_URL");
const transport = http(rpcUrl);
const publicClient = createPublicClient({ chain: sepolia, transport });
const funder = privateKeyToAccount(envKey("DEPLOYER_PRIVATE_KEY"));
const funderWallet = createWalletClient({ account: funder, chain: sepolia, transport });
const usdcOwner = privateKeyToAccount(generatePrivateKey());
const plainOwner = privateKeyToAccount(generatePrivateKey());
const walletOf = (account: PrivateKeyAccount) => createWalletClient({ account, chain: sepolia, transport });

async function mined(hash: Hex, label: string): Promise<Hex> {
  const receipt = await publicClient.waitForTransactionReceipt({ hash });
  assert.equal(receipt.status, "success", `${label} ${hash} reverted`);
  return hash;
}

const results: Array<{ step: string; detail: string }> = [];
async function step(name: string, run: () => Promise<string>): Promise<void> {
  process.stdout.write(`- ${name} ... `);
  const detail = await run();
  results.push({ step: name, detail });
  console.log(`ok (${detail})`);
}

// --- Setup that has to happen before config is loaded: the plain token joins TOKENS. ---
let plainToken: Address = USDC;
await step("deploy plain (non-EIP-2612) test token and fund fresh owners", async () => {
  const artifact = z
    .object({ bytecode: z.object({ object: z.string().regex(/^0x[0-9a-fA-F]+$/) }) })
    .parse(JSON.parse(await readFile(new URL("../out/E2EPlainToken.sol/E2EPlainToken.json", import.meta.url), "utf8")));
  const deployHash = await funderWallet.deployContract({
    abi: plainTokenAbi,
    bytecode: `0x${artifact.bytecode.object.slice(2)}`,
    args: [funder.address],
  });
  const receipt = await publicClient.waitForTransactionReceipt({ hash: deployHash });
  assert.equal(receipt.status, "success");
  assert.ok(receipt.contractAddress, "no contract address");
  plainToken = getAddress(receipt.contractAddress);
  await mined(
    await funderWallet.writeContract({
      address: plainToken,
      abi: plainTokenAbi,
      functionName: "mint",
      args: [plainOwner.address, 10n * ONE],
    }),
    "mint",
  );
  // ETH for A0's swap only (the owner buying USDC); every authorization step below is gas-free for owners.
  await mined(await funderWallet.sendTransaction({ to: usdcOwner.address, value: parseEther("0.0003") }), "fund");
  return `token=${plainToken} usdcOwner=${usdcOwner.address} plainOwner=${plainOwner.address} (0 ETH)`;
});

const postgres = await startLocalPostgres();
process.env.DATABASE_URL = postgres.databaseUrl;
process.env.DATABASE_POOL_MAX = "1";
process.env.TOKENS = `${USDC},${plainToken}`;
delete process.env.BUNDLER_URL;
delete process.env.PAYMASTER_URL;

const { config } = await import("../src/config.js");
const { createApp } = await import("../src/api/app.js");
const { createRuntime } = await import("../src/runtime.js");
const { applySchema } = await import("../src/db/migrate.js");
const { UnifiedExecutor } = await import("../src/executor.js");
type PullRelayer = import("../src/executor.js").PullRelayer;
const { Permit2Relayer } = await import("../src/relayer/permit2Relayer.js");
const { resolveWorkerRelayerKey } = await import("../src/relayer/workerKey.js");
const { boundedSpenderAbi } = await import("../src/relayer/abi.js");
const { ERC2612_PERMIT_TYPES } = await import("../src/onboarding/erc2612.js");
const { executeApprovalPlan } = await import("../src/client/executeApprovalPlan.js");

const spender = config.spenderAddress;
const permit2 = config.permit2Address;
const treasury = config.treasuryAddress;
const runtime = createRuntime(config, config.relayerPrivateKey);
await applySchema(runtime.store.pool, { reset: true });
const workerAccount = privateKeyToAccount(
  resolveWorkerRelayerKey(config.relayerPrivateKey, config.workerRelayerPrivateKey),
);
const workerWallet = walletOf(workerAccount);
const workerRelayer = new Permit2Relayer({
  rpc: config.rpc,
  privateKey: resolveWorkerRelayerKey(config.relayerPrivateKey, config.workerRelayerPrivateKey),
  chainId: config.chainId,
  spender,
  permit2,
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

const opId = (label: string): Hex => keccak256(toHex(`syncnode-e2e-paths:${Date.now()}:${label}`));
const balanceOf = (token: Address, account: Address) =>
  publicClient.readContract({ address: token, abi: erc20Abi, functionName: "balanceOf", args: [account] });
const permit2Allowance = (token: Address, owner: Address) =>
  publicClient.readContract({ address: token, abi: erc20Abi, functionName: "allowance", args: [owner, permit2] });
const spenderAllowance = (token: Address, owner: Address) =>
  publicClient.readContract({ address: token, abi: erc20Abi, functionName: "allowance", args: [owner, spender] });
const pullState = async (owner: Address, token: Address) =>
  z
    .object({
      pullableNow: z.string(),
      limitedBy: z.string(),
      tokenDisabled: z.boolean(),
      source: z.string(),
      erc2612Direct: z.object({ allowance: z.string(), expiration: z.string() }),
    })
    .parse((await api("GET", `/api/permit2/allowance?owner=${owner}&token=${token}`)).body);
const executionBody = (operationId: Hex, owner: Address, token: Address, amount: bigint) => ({
  operationId,
  owner,
  token,
  amount: amount.toString(),
});
const planRequest = (owner: Address, token: Address, amount: bigint, all: boolean) =>
  api("POST", "/api/onboarding/approval-plan", {
    body: {
      owner,
      token,
      requiredAmount: amount.toString(),
      wallet: { supports4337: all, supports7702: all },
    },
  });

/** Delegates to the worker relayer; individual methods are overridden per scenario. */
function relayerWith(overrides: Partial<PullRelayer>): PullRelayer {
  return {
    readPullCapacity: (owner, token) => workerRelayer.readPullCapacity(owner, token),
    pull: (call) => workerRelayer.pull(call),
    wait: (hash) => workerRelayer.wait(hash),
    getReceipt: (hash) => workerRelayer.getReceipt(hash),
    getTransaction: (hash) => workerRelayer.getTransaction(hash),
    getTransactionCount: () => workerRelayer.getTransactionCount(),
    ...overrides,
  };
}

try {
  const treasuryUsdcBefore = await balanceOf(USDC, treasury);

  // ---------------- A. Real USDC via EIP-2612 ----------------
  await step("A0 owner acquires real Sepolia USDC (Uniswap V3 WETH/USDC 0.05%)", async () => {
    const hash = await walletOf(usdcOwner).writeContract({
      address: SWAP_ROUTER_02,
      abi: swapRouterAbi,
      functionName: "exactInputSingle",
      args: [
        {
          tokenIn: WETH,
          tokenOut: USDC,
          fee: 500,
          recipient: usdcOwner.address,
          amountIn: parseEther("0.0002"),
          amountOutMinimum: 5n * ONE,
          sqrtPriceLimitX96: 0n,
        },
      ],
      value: parseEther("0.0002"),
    });
    await mined(hash, "swap");
    const balance = await balanceOf(USDC, usdcOwner.address);
    assert.ok(balance >= 5n * ONE);
    assert.equal(await publicClient.getCode({ address: usdcOwner.address }), undefined);
    return `swap=${hash} usdc=${balance}`;
  });

  let usdcPermitBody: { owner: Address; token: Address; value: string; deadline: string; signature: Hex } | undefined;
  await step("A1 USDC plan is EIP2612_PERMIT to BoundedSpender; owner signs once, relayer activates it", async () => {
    const planRes = await planRequest(usdcOwner.address, USDC, USDC_BUDGET, false);
    assert.equal(planRes.status, 200, JSON.stringify(planRes.body));
    const parsed = z
      .object({
        strategy: z.literal("EIP2612_PERMIT"),
        authorization: z.literal("ERC2612_DIRECT"),
        typedData: z.object({
          domain: z.object({ name: z.string(), version: z.string(), chainId: z.number(), verifyingContract: z.string() }),
          message: z.object({ spender: z.string(), value: z.string(), nonce: z.string(), deadline: z.string() }),
        }),
      })
      .parse(planRes.body.plan);
    assert.equal(parsed.typedData.domain.name, "USDC");
    assert.equal(parsed.typedData.domain.version, "2");
    assert.equal(getAddress(parsed.typedData.domain.verifyingContract), USDC);
    assert.equal(getAddress(parsed.typedData.message.spender), spender);
    const ethBefore = await publicClient.getBalance({ address: usdcOwner.address });
    const execution = await executeApprovalPlan(
      {
        strategy: "EIP2612_PERMIT",
        authorization: "ERC2612_DIRECT",
        calls: null,
        sponsored: true,
        typedData: {
          domain: { ...parsed.typedData.domain, verifyingContract: USDC },
          types: ERC2612_PERMIT_TYPES,
          primaryType: "Permit",
          message: {
            owner: usdcOwner.address,
            spender,
            value: BigInt(parsed.typedData.message.value),
            nonce: BigInt(parsed.typedData.message.nonce),
            deadline: BigInt(parsed.typedData.message.deadline),
          },
        },
      },
      { erc2612: { walletClient: walletOf(usdcOwner), account: usdcOwner } },
    );
    assert.equal(execution.kind, "permitSignature");
    if (execution.kind !== "permitSignature") throw new Error("unreachable");
    usdcPermitBody = {
      owner: usdcOwner.address,
      token: USDC,
      value: parsed.typedData.message.value,
      deadline: parsed.typedData.message.deadline,
      signature: execution.signature,
    };
    const relayed = await api("POST", "/api/onboarding/erc2612-permit", { internal: true, body: usdcPermitBody });
    assert.equal(relayed.status, 200, JSON.stringify(relayed.body));
    assert.equal(relayed.body.status, "CONFIRMED");
    const activationHash: Hex = `0x${z.string().regex(/^0x[0-9a-fA-F]{64}$/).parse(relayed.body.hash).slice(2)}`;

    assert.equal(await spenderAllowance(USDC, usdcOwner.address), USDC_BUDGET);
    assert.equal(await permit2Allowance(USDC, usdcOwner.address), 0n, "the direct path never touches Permit2");
    assert.equal(await publicClient.getBalance({ address: usdcOwner.address }), ethBefore);
    const ttl = await publicClient.readContract({
      address: spender,
      abi: boundedSpenderAbi,
      functionName: "ERC2612_AUTHORIZATION_TTL",
    });
    const receipt = await publicClient.getTransactionReceipt({ hash: activationHash });
    const block = await publicClient.getBlock({ blockNumber: receipt.blockNumber });
    const state = await pullState(usdcOwner.address, USDC);
    assert.equal(state.source, "ERC20_ALLOWANCE");
    assert.equal(state.erc2612Direct.allowance, USDC_BUDGET.toString());
    assert.equal(BigInt(state.erc2612Direct.expiration), block.timestamp + BigInt(ttl));
    assert.notEqual(state.limitedBy, "notActivated");
    return `activate=${activationHash} expiry=+${ttl}s pullableNow=${state.pullableNow} owner ETH unchanged`;
  });

  await step("A1b replaying the consumed signature is refused off-chain (nonce advanced), nothing broadcast", async () => {
    if (!usdcPermitBody) throw new Error("A1 did not run");
    const relayer = privateKeyToAccount(config.relayerPrivateKey).address;
    const relayerNonce = await publicClient.getTransactionCount({ address: relayer });
    const replay = await api("POST", "/api/onboarding/erc2612-permit", { internal: true, body: usdcPermitBody });
    assert.equal(replay.status, 401, JSON.stringify(replay.body));
    assert.match(String(replay.body.error), /Invalid EIP-2612 permit signature/);
    assert.equal(await publicClient.getTransactionCount({ address: relayer }), relayerNonce);
    assert.equal(await spenderAllowance(USDC, usdcOwner.address), USDC_BUDGET);
    return `401 "${String(replay.body.error)}", relayer nonce unchanged`;
  });

  await step("A2 synchronous USDC pull to treasury straight from the ERC-20 allowance", async () => {
    const res = await api("POST", "/api/execution", {
      internal: true,
      body: executionBody(opId("usdc-1"), usdcOwner.address, USDC, ONE),
    });
    assert.equal(res.status, 200, JSON.stringify(res.body));
    assert.equal(res.body.status, "CONFIRMED");
    assert.equal((await balanceOf(USDC, treasury)) - treasuryUsdcBefore, ONE);
    assert.equal(await spenderAllowance(USDC, usdcOwner.address), USDC_BUDGET - ONE);
    return `pull=${String(res.body.transactionHash)} (no Permit2 step)`;
  });

  // ---------------- C1. Receipt timeout → UNKNOWN, reconcile from receipt ----------------
  await step("C1 broadcast with receipt timeout → UNKNOWN; reservation blocks a second pull; reconcile confirms", async () => {
    const timeoutExecutor = new UnifiedExecutor(
      runtime.store,
      relayerWith({ wait: (hash) => publicClient.waitForTransactionReceipt({ hash, timeout: 1 }) }),
    );
    const op = opId("usdc-timeout");
    await runtime.store.saveRequest({ operationId: op, owner: usdcOwner.address, token: USDC, amount: ONE });
    const outcome = await timeoutExecutor.execute(op);
    assert.equal(outcome.status, "UNKNOWN", JSON.stringify(outcome));
    assert.ok(outcome.transactionHash, "UNKNOWN must keep the broadcast hash");
    const row = await runtime.store.getExecution(op);
    assert.equal(row?.status, "UNKNOWN");

    const blocked = await api("POST", "/api/execution", {
      internal: true,
      body: executionBody(opId("usdc-while-unknown"), usdcOwner.address, USDC, ONE),
    });
    assert.equal(blocked.status, 400, JSON.stringify(blocked.body));
    assert.equal(blocked.body.code, "CAPACITY_EXCEEDED");
    assert.match(String(blocked.body.error), /minus 1000000 in flight/);

    await publicClient.waitForTransactionReceipt({ hash: outcome.transactionHash, confirmations: 2 });
    const reconciled = await api("POST", `/api/execution/${op}/reconcile`, { internal: true });
    assert.equal(reconciled.status, 200, JSON.stringify(reconciled.body));
    assert.equal(reconciled.body.status, "CONFIRMED");
    assert.equal((await balanceOf(USDC, treasury)) - treasuryUsdcBefore, 2n * ONE);
    return `pull=${outcome.transactionHash} UNKNOWN → CONFIRMED`;
  });

  // ---------------- C2. Signed pull never broadcast, nonce consumed → reservation kept ----------------
  await step("C2 signed pull dropped + relayer nonce advanced → reconcile stays UNKNOWN, reservation kept", async () => {
    let droppedHash: Hex = "0x";
    let replacementHash: Hex = "0x";
    let droppedNonce = -1;
    const droppingExecutor = new UnifiedExecutor(
      runtime.store,
      relayerWith({
        pull: async (call) => {
          droppedNonce = await workerRelayer.getTransactionCount();
          const data = encodeFunctionData({
            abi: boundedSpenderAbi,
            functionName: "pull",
            args: [call.owner, call.token, call.amount],
          });
          const prepared = await workerWallet.prepareTransactionRequest({ to: spender, data, nonce: droppedNonce });
          droppedHash = keccak256(await workerWallet.signTransaction(prepared));
          replacementHash = await workerWallet.sendTransaction({
            to: workerAccount.address,
            value: 0n,
            nonce: droppedNonce,
          });
          await mined(replacementHash, "nonce replacement");
          return {
            kind: "uncertain",
            hash: droppedHash,
            nonce: droppedNonce,
            error: "E2E: signed pull never reached the network; its nonce was consumed by another tx",
          };
        },
      }),
    );
    const op = opId("usdc-dropped");
    const ownerUsdcBefore = await balanceOf(USDC, usdcOwner.address);
    const treasuryBefore = await balanceOf(USDC, treasury);
    await runtime.store.saveRequest({ operationId: op, owner: usdcOwner.address, token: USDC, amount: ONE });
    const outcome = await droppingExecutor.execute(op);
    assert.equal(outcome.status, "UNKNOWN", JSON.stringify(outcome));
    const row = await runtime.store.getExecution(op);
    assert.equal(row?.status, "UNKNOWN");
    assert.equal(row?.txHash, droppedHash);
    assert.equal(row?.relayerNonce, droppedNonce);
    assert.ok((await workerRelayer.getTransactionCount()) > droppedNonce, "relayer nonce must have advanced");
    assert.equal(await workerRelayer.getReceipt(droppedHash), null);

    const reconciled = await api("POST", `/api/execution/${op}/reconcile`, { internal: true });
    assert.equal(reconciled.status, 202, JSON.stringify(reconciled.body));
    assert.equal(reconciled.body.status, "UNKNOWN");

    const chain = await pullState(usdcOwner.address, USDC);
    assert.equal(chain.pullableNow, ONE.toString(), "chain still allows the pull");
    const blocked = await api("POST", "/api/execution", {
      internal: true,
      body: executionBody(opId("usdc-after-drop"), usdcOwner.address, USDC, ONE),
    });
    assert.equal(blocked.status, 400, JSON.stringify(blocked.body));
    assert.equal(blocked.body.code, "CAPACITY_EXCEEDED");
    assert.match(String(blocked.body.error), /minus 1000000 in flight/);
    assert.equal(await balanceOf(USDC, usdcOwner.address), ownerUsdcBefore);
    assert.equal(await balanceOf(USDC, treasury), treasuryBefore);
    return `nonce ${droppedNonce} used by ${replacementHash}; chain pullableNow=1000000, backend refuses`;
  });

  // ---------------- B. Non-EIP-2612 token, plain EOA → no sponsored path ----------------
  await step("B1 plain EOA + non-EIP-2612 token → 422 NO_SPONSORED_PATH; the owner is never asked to pay", async () => {
    const nonceBefore = await publicClient.getTransactionCount({ address: plainOwner.address });
    const plain = await planRequest(plainOwner.address, plainToken, PLAIN_BUDGET, false);
    assert.equal(plain.status, 422, JSON.stringify(plain.body));
    assert.equal(plain.body.code, "NO_SPONSORED_PATH");
    assert.equal(plain.body.plan, undefined);
    // This run configures no bundler / paymaster, so even a wallet claiming 4337 + 7702 has no sponsored path.
    const capable = await planRequest(plainOwner.address, plainToken, PLAIN_BUDGET, true);
    assert.equal(capable.status, 422, JSON.stringify(capable.body));
    assert.equal(capable.body.code, "NO_SPONSORED_PATH");
    assert.equal(await publicClient.getTransactionCount({ address: plainOwner.address }), nonceBefore);
    assert.equal(await publicClient.getBalance({ address: plainOwner.address }), 0n);
    assert.equal(await permit2Allowance(plainToken, plainOwner.address), 0n);
    return `422 ${String(plain.body.code)} (also with 4337/7702 claimed but no sponsor configured); owner nonce, ETH 0, allowance 0 unchanged`;
  });

  console.log(`\nE2E paths passed: ${results.length} steps`);
} finally {
  server.close();
  await runtime.store.pool.end();
  await postgres.close();
}
