/**
 * Level 2 bundler preflight on Sepolia — the production Direct4337 path with a fresh controller key.
 *
 * Same steps as apps/web `prepareSponsoredUserOperation` + `sendSignedUserOperation`, through the
 * running SyncNode: plan → pm_getPaymasterStubData → eth_estimateUserOperationGas →
 * pm_getPaymasterData (final gate: live fee caps) → controller signature → eth_sendUserOperation.
 *
 * The bundler applies ERC-7562 only on send. If it refuses the paymaster's stake it answers
 * -32505 with its own `minimumStake` / `minimumUnstakeDelay` (ERC-7769), printed here; nothing is
 * included. If it accepts, the operation is broadcast: the project paymaster pays for activating
 * 1 USDC of Permit2 allowance on a throwaway account that holds nothing.
 *
 * The controller key is generated per run and never printed.
 *
 *   SYNCNODE_URL=http://127.0.0.1:4100 npx tsx scripts/level2BundlerPreflight.ts
 */
import "dotenv/config";
import { createPublicClient, encodeFunctionData, formatEther, formatGwei, getAddress, http, toHex, type Address, type Hex } from "viem";
import { entryPoint07Abi } from "viem/account-abstraction";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { sepolia } from "viem/chains";
import { controlled4337AccountAbi, controlledUserOperationTypedData } from "../src/sponsored/accounts.js";
import { packedUserOperationHash, type PackedUserOperation } from "../src/sponsored/executionEvidence.js";
import { ENTRY_POINT_V07 } from "../src/sponsored/plan.js";
import { packUint128Pair } from "../src/sponsored/userOperation.js";

const API = process.env.SYNCNODE_URL ?? "http://127.0.0.1:4100";
const USDC = getAddress("0x1c7D4B196Cb0C7B01d743Fbc6116a902379C7238");
const CHAIN_HEX = toHex(sepolia.id);
/** Same estimation-only signature as apps/web Direct4337: well-formed, from no controller. */
const ESTIMATION_SIGNATURE: Hex =
  "0xfffffffffffffffffffffffffffffff0000000000000000000000000000000007aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa1c";

function env(name: string): string {
  const value = process.env[name]?.trim();
  if (!value) throw new Error(`${name} is required`);
  return value;
}

const client = createPublicClient({ chain: sepolia, transport: http(process.env.SEPOLIA_RPC_URL ?? env("RPC_URL")) });
const controller = privateKeyToAccount(generatePrivateKey());

type Json = Record<string, unknown>;
const isRecord = (value: unknown): value is Json => typeof value === "object" && value !== null && !Array.isArray(value);

type RpcAnswer = { result: unknown } | { error: { code: unknown; message: unknown; data: unknown } };

async function rpc(path: "/api/paymaster" | "/api/bundler", method: string, params: unknown[]): Promise<RpcAnswer> {
  const res = await fetch(`${API}${path}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
  });
  const body: unknown = await res.json();
  if (isRecord(body) && isRecord(body.error)) return { error: { code: body.error.code, message: body.error.message, data: body.error.data } };
  if (isRecord(body) && "result" in body) return { result: body.result };
  throw new Error(`${method}: HTTP ${res.status} without a JSON-RPC answer`);
}

async function result(path: "/api/paymaster" | "/api/bundler", method: string, params: unknown[]): Promise<unknown> {
  const answer = await rpc(path, method, params);
  if ("error" in answer) throw new Error(`${method} refused: ${JSON.stringify(answer.error)}`);
  return answer.result;
}

function quantity(value: unknown, what: string): bigint {
  if (typeof value !== "string" || !/^0x[0-9a-fA-F]+$/.test(value)) throw new Error(`${what} is not a quantity`);
  return BigInt(value);
}

function hexData(value: unknown, what: string): Hex {
  if (typeof value !== "string" || !/^0x([0-9a-fA-F]{2})*$/.test(value)) throw new Error(`${what} is not hex data`);
  return `0x${value.slice(2)}`;
}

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
  paymaster?: Address;
  paymasterVerificationGasLimit?: bigint;
  paymasterPostOpGasLimit?: bigint;
  paymasterData?: Hex;
  signature: Hex;
}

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
          paymasterVerificationGasLimit: toHex(op.paymasterVerificationGasLimit ?? 0n),
          paymasterPostOpGasLimit: toHex(op.paymasterPostOpGasLimit ?? 0n),
          paymasterData: op.paymasterData ?? "0x",
        }
      : {}),
    signature: op.signature,
  };
}

function pack(op: Op): PackedUserOperation {
  if (!op.paymaster) throw new Error("A Level 2 operation names the paymaster");
  return {
    sender: op.sender,
    nonce: op.nonce,
    initCode: op.factory ? `0x${op.factory.slice(2)}${(op.factoryData ?? "0x").slice(2)}` : "0x",
    callData: op.callData,
    accountGasLimits: packUint128Pair(op.verificationGasLimit, op.callGasLimit),
    preVerificationGas: op.preVerificationGas,
    gasFees: packUint128Pair(op.maxPriorityFeePerGas, op.maxFeePerGas),
    paymasterAndData: `0x${op.paymaster.slice(2)}${toHex(op.paymasterVerificationGasLimit ?? 0n, { size: 16 }).slice(2)}${toHex(op.paymasterPostOpGasLimit ?? 0n, { size: 16 }).slice(2)}${(op.paymasterData ?? "0x").slice(2)}`,
    signature: op.signature,
  };
}

function paymasterFields(value: unknown, expected: Address, stage: string) {
  if (!isRecord(value) || typeof value.paymaster !== "string") throw new Error(`${stage}: malformed paymaster answer`);
  if (getAddress(value.paymaster) !== expected) throw new Error(`${stage}: paymaster is not the plan's`);
  return {
    paymaster: expected,
    paymasterData: hexData(value.paymasterData, `${stage} paymasterData`),
    paymasterVerificationGasLimit: quantity(value.paymasterVerificationGasLimit, `${stage} paymasterVerificationGasLimit`),
    paymasterPostOpGasLimit: quantity(value.paymasterPostOpGasLimit, `${stage} paymasterPostOpGasLimit`),
  };
}

async function createPlan() {
  const res = await fetch(`${API}/api/permit2/plans`, {
    method: "POST",
    headers: { "content-type": "application/json", "x-internal-api-key": env("INTERNAL_API_KEY") },
    body: JSON.stringify({ owner: controller.address, token: USDC, amount: "1000000" }),
  });
  const body: unknown = await res.json();
  const batch = isRecord(body) ? body.accountBatch : undefined;
  if (!res.ok || !isRecord(body) || typeof body.id !== "string" || !isRecord(batch) || !Array.isArray(batch.calls)) {
    throw new Error(`Plan creation failed: HTTP ${res.status} ${JSON.stringify(body).slice(0, 300)}`);
  }
  const calls = batch.calls.map((call: unknown) => {
    if (!isRecord(call) || typeof call.to !== "string") throw new Error("Malformed plan call");
    return { target: getAddress(call.to), value: quantity(call.value, "call value"), data: hexData(call.data, "call data") };
  });
  return {
    id: body.id,
    context: { planId: body.id, planToken: batch.planToken, policyId: batch.policyId, planHash: batch.planHash },
    account: getAddress(String(batch.executionAccount)),
    factory: getAddress(String(batch.accountFactory)),
    factoryData: hexData(batch.accountFactoryData, "accountFactoryData"),
    paymaster: getAddress(String(batch.expectedPaymaster)),
    calls,
  };
}

async function main(): Promise<void> {
  const plan = await createPlan();
  const info = await client.readContract({ address: ENTRY_POINT_V07, abi: entryPoint07Abi, functionName: "getDepositInfo", args: [plan.paymaster] });
  console.log(`controller ${controller.address} (fresh) | account ${plan.account} | plan ${plan.id}`);
  console.log(`paymaster ${plan.paymaster} deposit ${formatEther(info.deposit)} ETH stake ${formatEther(info.stake)} ETH unstakeDelay ${info.unstakeDelaySec}s`);

  const [nonce, code, gasPrice] = await Promise.all([
    client.readContract({ address: ENTRY_POINT_V07, abi: entryPoint07Abi, functionName: "getNonce", args: [plan.account, 0n] }),
    client.getCode({ address: plan.account }),
    result("/api/bundler", "pimlico_getUserOperationGasPrice", []),
  ]);
  const fast = isRecord(gasPrice) ? gasPrice.fast : undefined;
  if (!isRecord(fast)) throw new Error("malformed gas price");
  const base: Op = {
    sender: plan.account,
    nonce,
    ...(code && code !== "0x" ? {} : { factory: plan.factory, factoryData: plan.factoryData }),
    callData: encodeFunctionData({ abi: controlled4337AccountAbi, functionName: "executeBatch", args: [plan.calls] }),
    callGasLimit: 0n,
    verificationGasLimit: 0n,
    preVerificationGas: 0n,
    maxFeePerGas: quantity(fast.maxFeePerGas, "maxFeePerGas"),
    maxPriorityFeePerGas: quantity(fast.maxPriorityFeePerGas, "maxPriorityFeePerGas"),
    signature: "0x",
  };

  const stub = paymasterFields(
    await result("/api/paymaster", "pm_getPaymasterStubData", [rpcOp(base), ENTRY_POINT_V07, CHAIN_HEX, plan.context]),
    plan.paymaster,
    "stub",
  );
  const estimate = await result("/api/bundler", "eth_estimateUserOperationGas", [rpcOp({ ...base, ...stub, signature: ESTIMATION_SIGNATURE }), ENTRY_POINT_V07]);
  if (!isRecord(estimate)) throw new Error("malformed gas estimate");
  const unsigned: Op = {
    ...base,
    callGasLimit: quantity(estimate.callGasLimit, "callGasLimit"),
    verificationGasLimit: quantity(estimate.verificationGasLimit, "verificationGasLimit"),
    preVerificationGas: quantity(estimate.preVerificationGas, "preVerificationGas"),
    paymaster: stub.paymaster,
    paymasterVerificationGasLimit: stub.paymasterVerificationGasLimit,
    paymasterPostOpGasLimit: stub.paymasterPostOpGasLimit,
  };
  const final = paymasterFields(
    await result("/api/paymaster", "pm_getPaymasterData", [rpcOp({ ...unsigned, paymasterData: stub.paymasterData }), ENTRY_POINT_V07, CHAIN_HEX, plan.context]),
    plan.paymaster,
    "final",
  );
  const op: Op = { ...unsigned, paymasterData: final.paymasterData };
  const gasTotal = op.callGasLimit + op.verificationGasLimit + op.preVerificationGas + (op.paymasterVerificationGasLimit ?? 0n);
  console.log(
    `final gate accepted: maxFee ${formatGwei(op.maxFeePerGas)} gwei priority ${formatGwei(op.maxPriorityFeePerGas)} gwei ` +
      `preVerificationGas ${op.preVerificationGas} total gas ${gasTotal} max cost ${formatEther(gasTotal * op.maxFeePerGas)} ETH`,
  );

  const userOpHash = packedUserOperationHash(pack(op), ENTRY_POINT_V07, sepolia.id);
  const signature = await controller.signTypedData(controlledUserOperationTypedData({ account: op.sender, chainId: sepolia.id, userOpHash }));
  const sent = await rpc("/api/bundler", "eth_sendUserOperation", [rpcOp({ ...op, signature }), ENTRY_POINT_V07]);
  if ("error" in sent) {
    console.log(`SEND REFUSED code ${String(sent.error.code)}: ${String(sent.error.message)}`);
    console.log(`data ${JSON.stringify(sent.error.data)}`);
    process.exitCode = 1;
    return;
  }
  if (typeof sent.result !== "string" || sent.result.toLowerCase() !== userOpHash.toLowerCase()) {
    throw new Error(`bundler answered another hash ${String(sent.result)}`);
  }
  console.log(`SEND ACCEPTED userOpHash ${userOpHash}`);

  for (let i = 0; i < 40; i++) {
    const receipt = await rpc("/api/bundler", "eth_getUserOperationReceipt", [userOpHash]);
    if ("result" in receipt && isRecord(receipt.result)) {
      const r = receipt.result;
      const tx = isRecord(r.receipt) ? r.receipt.transactionHash : undefined;
      console.log(`included: success ${String(r.success)} tx ${String(tx)} actualGasCost ${formatEther(quantity(r.actualGasCost, "actualGasCost"))} ETH`);
      return;
    }
    await new Promise((resolve) => setTimeout(resolve, 3_000));
  }
  console.log("no receipt within 120s (still pending)");
}

main().catch((error: unknown) => {
  console.error((error instanceof Error ? error.message : String(error)).replace(/https?:\/\/\S+/g, "<url>"));
  process.exitCode = 1;
});
