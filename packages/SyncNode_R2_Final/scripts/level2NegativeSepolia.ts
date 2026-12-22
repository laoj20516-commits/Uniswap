/**
 * Level 2 negative scenarios on Sepolia — simulation only, nothing is broadcast.
 *
 *   Chain:   `eth_call EntryPoint.handleOps` against the deployed v0.7 EntryPoint, account generation
 *            and SponsoredPlanPaymaster. A valid operation (control) must pass; every tampered one must
 *            revert with the expected AAxx code / account error.
 *   Gate:    `pm_getPaymasterStubData` on the running SyncNode for an issued plan; every operation that
 *            is not exactly the plan's must be refused before the paymaster signs.
 *   Bundler: the restricted bundler proxy refuses foreign paymasters / factories / EntryPoints itself;
 *            operations already proven invalid on chain are sent to the real bundler, which must refuse.
 *            An operation is sent to the bundler only after its handleOps simulation reverted.
 *
 * The controller and attacker are fresh keys per run (never printed). SPONSOR_PAYMASTER_SIGNER_KEY
 * signs paymaster data locally for the chain checks, the same signature the gate would issue.
 *
 *   SYNCNODE_URL=http://127.0.0.1:4100 npx tsx scripts/level2NegativeSepolia.ts
 */
import "dotenv/config";
import {
  BaseError,
  concat,
  createPublicClient,
  decodeErrorResult,
  decodeFunctionData,
  encodeFunctionData,
  getAddress,
  http,
  maxUint160,
  pad,
  parseAbi,
  toHex,
  type Address,
  type Hex,
} from "viem";
import { entryPoint07Abi } from "viem/account-abstraction";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { sepolia } from "viem/chains";
import {
  controlled4337AccountAbi,
  controlled4337FactoryAbi,
  controlledAccountFactoryData,
  controlledUserOperationTypedData,
  predictControlledAccount,
} from "../src/sponsored/accounts.js";
import { packedUserOperationHash, type PackedUserOperation } from "../src/sponsored/executionEvidence.js";
import { ENTRY_POINT_V07 } from "../src/sponsored/plan.js";
import {
  STUB_SIGNATURE,
  encodeSponsorPaymasterData,
  packUint128Pair,
  sponsorPaymasterHash,
} from "../src/sponsored/userOperation.js";

const CHAIN_ID = sepolia.id;
const API = process.env.SYNCNODE_URL ?? "http://127.0.0.1:4100";
const USDC = getAddress("0x1c7D4B196Cb0C7B01d743Fbc6116a902379C7238");
const WETH = getAddress("0xfFf9976782d46CC05630D1f6eBAb18b2324d6B14");
const ENTRY_POINT_V06 = getAddress("0x5FF137D4b0FDCD49DcA30c7CF57E578a026d2789");
/** A third-party paymaster seen on Sepolia (Pimlico); the account must refuse it as an attacker paymaster. */
const FOREIGN_PAYMASTER = getAddress("0x777777777777AeC03fd955926DbF81597e66834C");
/**
 * Deployed accounts of the current generation (LEVEL2_DIRECT4337.md §13.8): the bundler preflight's and
 * the canary's. They must belong to CONTROLLED_ACCOUNT_FACTORY, or the account refuses this paymaster
 * (AA23 WrongPaymaster) before the controller signature the scenarios exercise.
 */
const OTHER_CONTROLLERS_ACCOUNT = getAddress("0x3beF9AB76a2ea9f33aDB7553808a179541560d36");
const DEPLOYED_ACCOUNT = getAddress("0x5D5cEb2df28ECcC36e64fb00238464e38C911624");

function env(name: string): string {
  const value = process.env[name]?.trim();
  if (!value) throw new Error(`${name} is required`);
  return value;
}

function envKey(name: string): Hex {
  const raw = env(name).replace(/^0x/, "");
  if (!/^[0-9a-fA-F]{64}$/.test(raw)) throw new Error(`${name} is not a 32-byte hex key`);
  return `0x${raw}`;
}

const client = createPublicClient({ chain: sepolia, transport: http(process.env.SEPOLIA_RPC_URL ?? env("RPC_URL")) });
const paymasterSigner = privateKeyToAccount(envKey("SPONSOR_PAYMASTER_SIGNER_KEY"));
const FACTORY = getAddress(env("CONTROLLED_ACCOUNT_FACTORY"));
const PAYMASTER = getAddress(env("SPONSOR_PAYMASTER_ADDRESS"));
const INTERNAL_API_KEY = env("INTERNAL_API_KEY");

const controller = privateKeyToAccount(generatePrivateKey());
const attacker = privateKeyToAccount(generatePrivateKey());
const CALLER = attacker.address;

const errorsAbi = parseAbi([
  "error FailedOp(uint256 opIndex, string reason)",
  "error FailedOpWithRevert(uint256 opIndex, string reason, bytes inner)",
  "error MissingRequiredPaymaster()",
  "error WrongPaymaster(address paymaster)",
  "error PrefundNotAllowed(uint256 missingAccountFunds)",
  "error NotEntryPoint()",
  "error NotController()",
  "error SenderMismatch()",
]);
const callAbi = parseAbi([
  "function approve(address spender,uint256 amount) returns (bool)",
  "function approve(address token,address spender,uint160 amount,uint48 expiration)",
  "function activatePermit2Allowance(address token)",
]);
const paymasterReadAbi = parseAbi(["function verifyingSigner() view returns (address)", "function getDeposit() view returns (uint256)"]);

// ---------------------------------------------------------------------------------------------
// UserOperation building
// ---------------------------------------------------------------------------------------------

type Call = { target: Address; value: bigint; data: Hex };

interface Op {
  sender: Address;
  nonce: bigint;
  factory?: Address;
  factoryData?: Hex;
  callData: Hex;
  callGasLimit: bigint;
  verificationGasLimit: bigint;
  preVerificationGas: bigint;
  maxFeePerGas: bigint;
  maxPriorityFeePerGas: bigint;
  /** `undefined`: no paymaster (user-paid operation). */
  paymaster: Address | undefined;
  paymasterVerificationGasLimit: bigint;
  paymasterPostOpGasLimit: bigint;
  paymasterData: Hex;
  /** Replaces the packed paymasterAndData (malformed-field scenarios). */
  rawPaymasterAndData?: Hex;
  signature: Hex;
}

function executeBatch(calls: readonly Call[]): Hex {
  return encodeFunctionData({ abi: controlled4337AccountAbi, functionName: "executeBatch", args: [calls] });
}

function baseOp(sender: Address, calls: readonly Call[], deploy: boolean): Op {
  return {
    sender,
    nonce: 0n,
    ...(deploy ? { factory: FACTORY, factoryData: controlledAccountFactoryData(controller.address) } : {}),
    callData: executeBatch(calls),
    callGasLimit: 400_000n,
    verificationGasLimit: 600_000n,
    preVerificationGas: 100_000n,
    maxFeePerGas: 2_000_000_000n,
    maxPriorityFeePerGas: 1_000_000_000n,
    paymaster: PAYMASTER,
    paymasterVerificationGasLimit: 100_000n,
    paymasterPostOpGasLimit: 0n,
    paymasterData: "0x",
    signature: "0x",
  };
}

function pack(op: Op): PackedUserOperation {
  const paymasterAndData =
    op.rawPaymasterAndData ??
    (op.paymaster
      ? concat([
          op.paymaster,
          pad(toHex(op.paymasterVerificationGasLimit), { size: 16 }),
          pad(toHex(op.paymasterPostOpGasLimit), { size: 16 }),
          op.paymasterData,
        ])
      : "0x");
  return {
    sender: op.sender,
    nonce: op.nonce,
    initCode: op.factory ? concat([op.factory, op.factoryData ?? "0x"]) : "0x",
    callData: op.callData,
    accountGasLimits: packUint128Pair(op.verificationGasLimit, op.callGasLimit),
    preVerificationGas: op.preVerificationGas,
    gasFees: packUint128Pair(op.maxPriorityFeePerGas, op.maxFeePerGas),
    paymasterAndData,
    signature: op.signature,
  };
}

async function withPaymasterSignature(op: Op, validUntil: number): Promise<Op> {
  const hash = sponsorPaymasterHash({
    op: {
      sender: op.sender,
      nonce: op.nonce,
      ...(op.factory ? { deployment: { factory: op.factory, data: op.factoryData ?? "0x" } } : {}),
      callData: op.callData,
      callGasLimit: op.callGasLimit,
      verificationGasLimit: op.verificationGasLimit,
      preVerificationGas: op.preVerificationGas,
      maxFeePerGas: op.maxFeePerGas,
      maxPriorityFeePerGas: op.maxPriorityFeePerGas,
      paymasterVerificationGasLimit: op.paymasterVerificationGasLimit,
      paymasterPostOpGasLimit: op.paymasterPostOpGasLimit,
    },
    chainId: CHAIN_ID,
    paymaster: PAYMASTER,
    validUntil,
    validAfter: 0,
  });
  const signature = await paymasterSigner.signMessage({ message: { raw: hash } });
  return { ...op, paymasterData: encodeSponsorPaymasterData({ validUntil, validAfter: 0, signature }) };
}

async function withControllerSignature(op: Op, signer = controller): Promise<Op> {
  const userOpHash = packedUserOperationHash(pack(op), ENTRY_POINT_V07, CHAIN_ID);
  const signature = await signer.signTypedData(controlledUserOperationTypedData({ account: op.sender, chainId: CHAIN_ID, userOpHash }));
  return { ...op, signature };
}

/** Unpacked v0.7 wire form for the paymaster and bundler JSON-RPC. */
function rpcOp(op: Op): Record<string, string> {
  return {
    sender: op.sender,
    nonce: toHex(op.nonce),
    ...(op.factory ? { factory: op.factory, factoryData: op.factoryData ?? "0x" } : {}),
    callData: op.callData,
    callGasLimit: toHex(op.callGasLimit),
    verificationGasLimit: toHex(op.verificationGasLimit),
    preVerificationGas: toHex(op.preVerificationGas),
    maxFeePerGas: toHex(op.maxFeePerGas),
    maxPriorityFeePerGas: toHex(op.maxPriorityFeePerGas),
    ...(op.paymaster
      ? {
          paymaster: op.paymaster,
          paymasterVerificationGasLimit: toHex(op.paymasterVerificationGasLimit),
          paymasterPostOpGasLimit: toHex(op.paymasterPostOpGasLimit),
          paymasterData: op.paymasterData,
        }
      : {}),
    signature: op.signature,
  };
}

// ---------------------------------------------------------------------------------------------
// Checks
// ---------------------------------------------------------------------------------------------

function hasHexData(value: unknown): value is { data: Hex } {
  return typeof value === "object" && value !== null && "data" in value && typeof value.data === "string" && value.data.startsWith("0x");
}

function revertData(error: unknown): Hex | undefined {
  if (!(error instanceof BaseError)) return undefined;
  const found = error.walk(hasHexData);
  return hasHexData(found) ? found.data : undefined;
}

function describeRevert(data: Hex | undefined): string {
  if (!data || data === "0x") return "reverted (no data)";
  try {
    const decoded = decodeErrorResult({ abi: errorsAbi, data });
    if (decoded.errorName === "FailedOp") return decoded.args[1];
    if (decoded.errorName === "FailedOpWithRevert") return `${decoded.args[1]} / ${describeRevert(decoded.args[2])}`;
    return decoded.args && decoded.args.length > 0 ? `${decoded.errorName}(${decoded.args.join(",")})` : decoded.errorName;
  } catch {
    return `unknown revert ${data.slice(0, 10)}`;
  }
}

/** handleOps outcome: OK, or the decoded revert. Never sent as a transaction. */
async function simulateHandleOps(op: Op): Promise<{ ok: true } | { ok: false; reason: string }> {
  const data = encodeFunctionData({ abi: entryPoint07Abi, functionName: "handleOps", args: [[pack(op)], CALLER] });
  try {
    await client.call({ account: CALLER, to: ENTRY_POINT_V07, data, gas: 6_000_000n });
    return { ok: true };
  } catch (error) {
    return { ok: false, reason: describeRevert(revertData(error)) };
  }
}

async function simulateCall(to: Address, data: Hex): Promise<string> {
  try {
    await client.call({ account: CALLER, to, data, gas: 1_000_000n });
    return "OK";
  } catch (error) {
    return describeRevert(revertData(error));
  }
}

async function rpc(path: string, method: string, params: unknown[]): Promise<{ result?: unknown; reason?: string; message?: string }> {
  const res = await fetch(`${API}${path}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
  });
  const body: unknown = await res.json();
  if (typeof body !== "object" || body === null) return { message: `HTTP ${res.status} without a JSON object` };
  if ("error" in body && typeof body.error === "object" && body.error !== null) {
    const err = body.error;
    const message = "message" in err && typeof err.message === "string" ? err.message : "error";
    const reason =
      "data" in err && typeof err.data === "object" && err.data !== null && "reason" in err.data && typeof err.data.reason === "string"
        ? err.data.reason
        : undefined;
    return { message, ...(reason ? { reason } : {}) };
  }
  return "result" in body ? { result: body.result } : { message: `HTTP ${res.status}` };
}

type Row = { group: string; id: string; scenario: string; expected: string; actual: string; pass: boolean };
const rows: Row[] = [];

function record(group: string, id: string, scenario: string, expected: string, actual: string, pass: boolean): void {
  rows.push({ group, id, scenario, expected, actual, pass });
  console.log(`${pass ? "PASS" : "FAIL"} [${group}] ${id} ${scenario} — expected ${expected}; got ${actual}`);
}

async function chainCase(id: string, scenario: string, op: Op, expected: string | null): Promise<void> {
  const outcome = await simulateHandleOps(op);
  const actual = outcome.ok ? "OK" : outcome.reason;
  const pass = expected === null ? outcome.ok : !outcome.ok && outcome.reason.includes(expected);
  record("chain", id, scenario, expected ?? "OK", actual, pass);
}

async function gateCase(id: string, scenario: string, params: unknown[], expected: string | null): Promise<void> {
  const answer = await rpc("/api/paymaster", "pm_getPaymasterStubData", params);
  const actual = answer.reason ?? (answer.result !== undefined ? "stub issued" : (answer.message ?? "no answer"));
  const pass = expected === null ? answer.result !== undefined : answer.reason === expected || (answer.reason ?? "").startsWith(expected);
  record("gate", id, scenario, expected ?? "stub issued", actual, pass);
}

/** Sends to the bundler only an operation whose handleOps simulation reverted: it can never be included. */
async function bundlerCase(id: string, scenario: string, op: Op, expected: string, entryPoint: Address = ENTRY_POINT_V07): Promise<void> {
  const sim = await simulateHandleOps(op);
  if (sim.ok) {
    record("bundler", id, scenario, expected, "NOT SENT: the operation is valid on chain", false);
    return;
  }
  const answer = await rpc("/api/bundler", "eth_sendUserOperation", [rpcOp(op), entryPoint]);
  const actual = answer.reason ?? answer.message ?? (answer.result !== undefined ? `ACCEPTED ${String(answer.result)}` : "no answer");
  record("bundler", id, scenario, expected, actual, answer.result === undefined && actual.includes(expected));
}

// ---------------------------------------------------------------------------------------------
// Run
// ---------------------------------------------------------------------------------------------

async function createPlan(): Promise<{ planId: string; planToken: string; account: Address; calls: Call[] }> {
  const res = await fetch(`${API}/api/permit2/plans`, {
    method: "POST",
    headers: { "content-type": "application/json", "x-internal-api-key": INTERNAL_API_KEY },
    body: JSON.stringify({ owner: controller.address, token: USDC, amount: "1000000" }),
  });
  const body: unknown = await res.json();
  if (
    !res.ok ||
    typeof body !== "object" ||
    body === null ||
    !("id" in body) ||
    typeof body.id !== "string" ||
    !("accountBatch" in body) ||
    typeof body.accountBatch !== "object" ||
    body.accountBatch === null ||
    !("calls" in body.accountBatch) ||
    !Array.isArray(body.accountBatch.calls) ||
    !("executionAccount" in body.accountBatch) ||
    typeof body.accountBatch.executionAccount !== "string" ||
    !("planToken" in body.accountBatch) ||
    typeof body.accountBatch.planToken !== "string"
  ) {
    throw new Error(`Plan creation failed: HTTP ${res.status} ${JSON.stringify(body).slice(0, 300)}`);
  }
  const calls: Call[] = body.accountBatch.calls.map((call: unknown) => {
    if (typeof call !== "object" || call === null || !("to" in call) || !("data" in call) || typeof call.to !== "string" || typeof call.data !== "string") {
      throw new Error("Malformed plan call");
    }
    return { target: getAddress(call.to), value: 0n, data: `0x${call.data.slice(2)}` };
  });
  return { planId: body.id, planToken: body.accountBatch.planToken, account: getAddress(body.accountBatch.executionAccount), calls };
}

function replaceCall(calls: readonly Call[], index: number, call: Call): Call[] {
  return calls.map((c, i) => (i === index ? call : c));
}

async function main(): Promise<void> {
  const implementation = await client.readContract({ address: FACTORY, abi: controlled4337FactoryAbi, functionName: "accountImplementation" });
  const [verifyingSigner, deposit] = await Promise.all([
    client.readContract({ address: PAYMASTER, abi: paymasterReadAbi, functionName: "verifyingSigner" }),
    client.readContract({ address: PAYMASTER, abi: paymasterReadAbi, functionName: "getDeposit" }),
  ]);
  if (getAddress(verifyingSigner) !== paymasterSigner.address) throw new Error("SPONSOR_PAYMASTER_SIGNER_KEY is not the paymaster's verifyingSigner");
  const latest = await client.getBlock({ blockTag: "latest" });
  const validUntil = Number(latest.timestamp) + 600;
  console.log(`controller ${controller.address} (fresh, never funded) | attacker ${attacker.address}`);
  console.log(`paymaster ${PAYMASTER} deposit ${deposit} wei | factory ${FACTORY} | implementation ${implementation} | block ${latest.number}`);

  const plan = await createPlan();
  const predicted = predictControlledAccount({ factory: FACTORY, implementation, controller: controller.address });
  if (plan.account !== predicted) throw new Error(`Plan account ${plan.account} is not the predicted ${predicted}`);
  console.log(`plan ${plan.planId} | execution account ${plan.account} | ${plan.calls.length} calls`);

  const planCalls = plan.calls;
  const permit2Index = planCalls.findIndex((c) => decodeFunctionData({ abi: callAbi, data: c.data }).args.length === 4);
  const permit2Call = planCalls[permit2Index];
  if (!permit2Call) throw new Error("The plan has no Permit2.approve call");
  const permit2Args = decodeFunctionData({ abi: callAbi, data: permit2Call.data }).args;
  if (permit2Args.length !== 4) throw new Error("Unexpected Permit2.approve arguments");
  const [token, spender, amount, expiration] = permit2Args;
  const permit2Approve = (overrides: { token?: Address; spender?: Address; amount?: bigint; expiration?: number }): Call => ({
    target: permit2Call.target,
    value: 0n,
    data: encodeFunctionData({
      abi: callAbi,
      functionName: "approve",
      args: [overrides.token ?? token, overrides.spender ?? spender, overrides.amount ?? amount, overrides.expiration ?? expiration],
    }),
  });

  const signed = async (calls: readonly Call[], mutate: (op: Op) => Op = (op) => op): Promise<Op> =>
    withControllerSignature(await withPaymasterSignature(mutate(baseOp(plan.account, calls, true)), validUntil));

  // ---- Chain: EntryPoint v0.7 + Controlled4337Account + SponsoredPlanPaymaster (eth_call handleOps)
  const valid = await signed(planCalls);
  await chainCase("A0", "control: the plan's operation, paymaster + controller signatures", valid, null);
  await chainCase("B/AF", "no paymaster (user-paid operation)", await withControllerSignature({ ...baseOp(plan.account, planCalls, true), paymaster: undefined }), "MissingRequiredPaymaster");
  await chainCase("C/AG", "foreign paymaster (attacker / third-party)", await withControllerSignature({ ...baseOp(plan.account, planCalls, true), paymaster: FOREIGN_PAYMASTER, paymasterData: "0x" }), "WrongPaymaster");
  await chainCase("D1", "truncated paymasterAndData (paymaster address only)", await withControllerSignature({ ...baseOp(plan.account, planCalls, true), rawPaymasterAndData: PAYMASTER }), "AA93");
  await chainCase("D2", "project paymaster with a stub (invalid) signature", await withControllerSignature({ ...baseOp(plan.account, planCalls, true), paymasterData: encodeSponsorPaymasterData({ validUntil, validAfter: 0, signature: STUB_SIGNATURE }) }), "AA34");
  await chainCase("D3", "project paymaster with expired validity", await withControllerSignature(await withPaymasterSignature(baseOp(plan.account, planCalls, true), Number(latest.timestamp) - 60)), "AA32");
  await chainCase("F1", "controller signature from another key", await withControllerSignature(await withPaymasterSignature(baseOp(plan.account, planCalls, true), validUntil), attacker), "AA24");
  await chainCase("F2", "malformed controller signature (64 bytes)", { ...valid, signature: `0x${"11".repeat(64)}` }, "AA24");
  await chainCase("F3", "controller signed before the final paymasterData", await withPaymasterSignature(await withControllerSignature(baseOp(plan.account, planCalls, true)), validUntil), "AA24");
  const tamperedAmount = replaceCall(planCalls, permit2Index, permit2Approve({ amount: maxUint160 }));
  await chainCase("J/K", "callData changed to MAX after the paymaster signed (controller re-signs)", await withControllerSignature({ ...valid, callData: executeBatch(tamperedAmount) }), "AA34");
  const tamperedSpender = replaceCall(planCalls, permit2Index, permit2Approve({ spender: attacker.address }));
  await chainCase("M", "spender changed after the paymaster signed (controller re-signs)", await withControllerSignature({ ...valid, callData: executeBatch(tamperedSpender) }), "AA34");
  const otherAccountNonce = await client.readContract({ address: ENTRY_POINT_V07, abi: entryPoint07Abi, functionName: "getNonce", args: [OTHER_CONTROLLERS_ACCOUNT, 0n] });
  const otherAccountOp = withControllerSignature(await withPaymasterSignature({ ...baseOp(OTHER_CONTROLLERS_ACCOUNT, planCalls, false), nonce: otherAccountNonce }, validUntil));
  await chainCase("H", "another controller's deployed account as sender (current nonce)", await otherAccountOp, "AA24");

  // ---- Chain: entry points other than the EntryPoint
  const exitData = encodeFunctionData({ abi: controlled4337AccountAbi, functionName: "emergencyExit", args: [[USDC], [spender]] });
  for (const [id, scenario, data, expected] of [
    ["E1", "executeBatch called directly (not the EntryPoint)", executeBatch(planCalls), "NotEntryPoint"],
    ["E2", "execute called directly (not the EntryPoint)", encodeFunctionData({ abi: controlled4337AccountAbi, functionName: "execute", args: [USDC, 0n, "0x"] }), "NotEntryPoint"],
    ["E3", "emergencyExit from a non-controller", exitData, "NotController"],
  ] as const) {
    const actual = await simulateCall(DEPLOYED_ACCOUNT, data);
    record("chain", id, scenario, expected, actual, actual.includes(expected) || (expected === "NotController" && actual.startsWith("unknown revert")));
  }

  // ---- Gate: the paymaster refuses everything but the plan's exact operation
  const ctx = { planId: plan.planId, planToken: plan.planToken };
  const stubOp = (calls: readonly Call[], mutate: (op: Op) => Op = (op) => op) => rpcOp(mutate({ ...baseOp(plan.account, calls, true), paymaster: undefined }));
  const gateParams = (op: Record<string, string>, entryPoint: Address = ENTRY_POINT_V07, context: unknown = ctx, chain = toHex(CHAIN_ID)) => [op, entryPoint, chain, context];
  const otherToken = planCalls.map((c) => {
    const decoded = decodeFunctionData({ abi: callAbi, data: c.data });
    if (decoded.functionName === "activatePermit2Allowance") return { ...c, data: encodeFunctionData({ abi: callAbi, functionName: "activatePermit2Allowance", args: [WETH] }) };
    if (decoded.args.length === 4) return permit2Approve({ token: WETH });
    return { ...c, target: WETH };
  });
  const lastIndex = planCalls.length - 1;
  const swapped = [...planCalls];
  [swapped[0], swapped[1]] = [planCalls[1] ?? planCalls[0]!, planCalls[0]!];

  await gateCase("G0", "control: the plan's exact calls", gateParams(stubOp(planCalls)), null);
  await gateCase("J", "amount + 1", gateParams(stubOp(replaceCall(planCalls, permit2Index, permit2Approve({ amount: amount + 1n })))), "CALLDATA_MISMATCH");
  await gateCase("K", "MAX amount", gateParams(stubOp(tamperedAmount)), "CALLDATA_MISMATCH");
  await gateCase("L", "other token", gateParams(stubOp(otherToken)), "TARGET_MISMATCH");
  await gateCase("M", "other spender", gateParams(stubOp(tamperedSpender)), "CALLDATA_MISMATCH");
  await gateCase("N", "other expiration", gateParams(stubOp(replaceCall(planCalls, permit2Index, permit2Approve({ expiration: expiration + 86_400 })))), "CALLDATA_MISMATCH");
  await gateCase("O", "calls reordered", gateParams(stubOp(swapped)), "TARGET_MISMATCH");
  await gateCase("P1", "a call dropped", gateParams(stubOp(planCalls.slice(0, lastIndex))), "CALL_COUNT_MISMATCH");
  await gateCase("P2", "an extra call", gateParams(stubOp([...planCalls, planCalls[lastIndex]!])), "CALL_COUNT_MISMATCH");
  await gateCase("Q", "non-zero ETH value", gateParams(stubOp(replaceCall(planCalls, lastIndex, { ...planCalls[lastIndex]!, value: 1n }))), "ETH_VALUE_NOT_ALLOWED");
  await gateCase("R1", "unknown execution mode (emergencyExit via the EntryPoint)", gateParams(rpcOp({ ...baseOp(plan.account, planCalls, true), paymaster: undefined, callData: exitData })), "UNSUPPORTED_EXECUTION_MODE");
  await gateCase("R2", "undecodable callData", gateParams(rpcOp({ ...baseOp(plan.account, planCalls, true), paymaster: undefined, callData: "0xdeadbeef" })), "UNDECODABLE_CALLDATA");
  await gateCase("C", "foreign paymaster named", gateParams(stubOp(planCalls, (op) => ({ ...op, paymaster: FOREIGN_PAYMASTER }))), "PAYMASTER_MISMATCH");
  await gateCase("H", "another account as sender", gateParams(rpcOp({ ...baseOp(OTHER_CONTROLLERS_ACCOUNT, planCalls, false), paymaster: undefined })), "SENDER_MISMATCH");
  await gateCase("I1", "deployment through another factory", gateParams(stubOp(planCalls, (op) => ({ ...op, factory: PAYMASTER }))), "ACCOUNT_FACTORY_NOT_ALLOWED");
  await gateCase("I2", "factoryData for another controller", gateParams(stubOp(planCalls, (op) => ({ ...op, factoryData: controlledAccountFactoryData(attacker.address) }))), "FACTORY_DATA_MISMATCH");
  await gateCase("V6", "EntryPoint v0.6", gateParams(stubOp(planCalls), ENTRY_POINT_V06), "ENTRYPOINT_UNSUPPORTED");
  await gateCase("V6F", "v0.6 fields (initCode)", gateParams({ ...stubOp(planCalls), initCode: "0x" }), "ENTRYPOINT_FORMAT_UNSUPPORTED");
  await gateCase("CH", "another chain", gateParams(stubOp(planCalls), ENTRY_POINT_V07, ctx, toHex(1)), "CHAIN_MISMATCH");
  await gateCase("X1", "no plan context", gateParams(stubOp(planCalls), ENTRY_POINT_V07, {}), "PLAN_CONTEXT_REQUIRED");
  await gateCase("X2", "unknown plan id", gateParams(stubOp(planCalls), ENTRY_POINT_V07, { planId: "00000000-0000-4000-8000-000000000000" }), "PLAN_NOT_FOUND");
  await gateCase("X3", "plan id without its token (public id only)", gateParams(stubOp(planCalls), ENTRY_POINT_V07, { planId: plan.planId }), "PLAN_TOKEN_MISMATCH");
  await gateCase("X4", "plan id with another token", gateParams(stubOp(planCalls), ENTRY_POINT_V07, { planId: plan.planId, planToken: toHex(generatePrivateKey()) }), "PLAN_TOKEN_MISMATCH");

  // ---- Bundler: the proxy refuses before forwarding; the real bundler refuses operations invalid on chain
  await bundlerCase("B/AF", "user-paid operation (no paymaster)", await withControllerSignature({ ...baseOp(plan.account, planCalls, true), paymaster: undefined }), "PAYMASTER_REQUIRED");
  await bundlerCase("C/AG", "foreign paymaster", await withControllerSignature({ ...baseOp(plan.account, planCalls, true), paymaster: FOREIGN_PAYMASTER, paymasterData: "0x" }), "PAYMASTER_REQUIRED");
  await bundlerCase("I1", "deployment through another factory", await signed(planCalls, (op) => ({ ...op, factory: PAYMASTER })), "ACCOUNT_FACTORY_NOT_ALLOWED");
  await bundlerCase("V6", "EntryPoint v0.6", { ...valid, signature: `0x${"11".repeat(65)}` }, "ENTRYPOINT_UNSUPPORTED", ENTRY_POINT_V06);
  await bundlerCase("F1", "controller signature from another key (to the real bundler)", await withControllerSignature(await withPaymasterSignature(baseOp(plan.account, planCalls, true), validUntil), attacker), "AA24");
  await bundlerCase("J/K", "MAX after the paymaster signed", await withControllerSignature({ ...valid, callData: executeBatch(tamperedAmount) }), "PAYMASTER_SIGNATURE_INVALID");
  await bundlerCase("D2", "project paymaster with a stub (invalid) signature", await withControllerSignature({ ...baseOp(plan.account, planCalls, true), paymasterData: encodeSponsorPaymasterData({ validUntil, validAfter: 0, signature: STUB_SIGNATURE }) }), "PAYMASTER_SIGNATURE_INVALID");
  const noPlanEstimate = await rpc("/api/bundler", "eth_estimateUserOperationGas", [rpcOp({ ...baseOp(OTHER_CONTROLLERS_ACCOUNT, planCalls, false), nonce: otherAccountNonce }), ENTRY_POINT_V07]);
  record("bundler", "EST", "gas estimate for a sender without a sponsorable plan", "NO_SPONSORABLE_PLAN", noPlanEstimate.reason ?? noPlanEstimate.message ?? "forwarded", noPlanEstimate.reason === "NO_SPONSORABLE_PLAN");

  const failed = rows.filter((r) => !r.pass);
  console.log(`\n${rows.length - failed.length}/${rows.length} passed`);
  if (failed.length > 0) process.exitCode = 1;
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
