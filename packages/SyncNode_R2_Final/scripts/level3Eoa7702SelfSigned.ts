/**
 * T2 / T3 of the Level 3 EOA path, self-signed, on a LOCAL anvil fork of Sepolia (default and only
 * mode in this phase). Real fork contracts: EntryPoint v0.7, AmbireAccount7702, Permit2,
 * Level3PolicyFactory, the project paymaster (its verifyingSigner slot is overridden on the fork only,
 * so no real sponsor key is used) and snUSD. Each scenario uses a fresh 0-ETH EOA, deploys its
 * owner = EOA PolicySpender on the fork, signs the 7702 authorization and the Ambire4337AccountOp
 * itself, and calls handleOps in a type-4 transaction. Delegation and business state are recorded
 * separately. FalseApproveToken (T3) exists only on the fork: the production admission check and the
 * gate are not involved and have no bypass.
 *
 *   npx tsx scripts/level3Eoa7702SelfSigned.ts [--scenario T2|T3a|T3b|all] [--port 8578]
 *
 * `--broadcast` (Sepolia via a bundler) is refused in this phase. The fork RPC is the foundry.toml
 * `sepolia` alias; no URL or key is printed. Evidence: work/level3-eoa7702-selfsigned/<time>.json.
 */
import "dotenv/config";
import { spawn } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import {
  concat,
  createPublicClient,
  createTestClient,
  createWalletClient,
  decodeErrorResult,
  decodeEventLog,
  encodeFunctionData,
  erc20Abi,
  http,
  isAddressEqual,
  pad,
  parseAbi,
  parseEther,
  type Address,
  type Hex,
} from "viem";
import { entryPoint07Abi } from "viem/account-abstraction";
import { generatePrivateKey, privateKeyToAccount, type PrivateKeyAccount } from "viem/accounts";
import { sepolia } from "viem/chains";
import { classifyEoa7702Code, encodeAmbireExecuteBySender } from "../src/level3/eoa7702/ambireAccount7702.js";
import { parseEoa7702Config } from "../src/level3/eoa7702/eoa7702Config.js";
import { eoa7702SpenderSalt } from "../src/level3/eoa7702/eoa7702Registry.js";
import { readEoa7702Snapshot } from "../src/level3/eoa7702/eoa7702Snapshot.js";
import { level3ActivationSequence } from "../src/level3/direct4337Plan.js";
import { direct4337PolicyExpiration } from "../src/level3/direct4337Provision.js";
import { level3PolicyFactoryAbi, level3PolicyTuple } from "../src/level3/direct4337Registry.js";
import { hashLevel3PolicyStruct, type Level3Policy } from "../src/level3/policy.js";
import { sponsoredUserOperationHash } from "../src/sponsored/executionEvidence.js";
import { encodeSponsorPaymasterData, packUint128Pair, sponsorPaymasterHash } from "../src/sponsored/userOperation.js";

const { values } = parseArgs({
  options: {
    scenario: { type: "string", default: "all" },
    port: { type: "string", default: "8578" },
    broadcast: { type: "boolean", default: false },
    config: { type: "string", default: "config/level3.eoa7702.sepolia.json" },
  },
});
const log = (event: Record<string, unknown>) => console.log(JSON.stringify({ at: new Date().toISOString(), ...event }));
if (values.broadcast) {
  log({ event: "level3-eoa7702-selfsigned-refused", code: "BROADCAST_NOT_IN_THIS_PHASE", note: "Sepolia submission needs a provisioned spender, the gate and separate approval" });
  process.exit(2);
}
const ALL_SCENARIOS = ["T2", "T3a", "T3b"] as const;
type Scenario = (typeof ALL_SCENARIOS)[number];
const isScenario = (value: string): value is Scenario => ALL_SCENARIOS.some((s) => s === value);
const requested = values.scenario ?? "all";
if (requested !== "all" && !isScenario(requested)) throw new Error(`unknown scenario ${requested}`);
const scenarios: readonly Scenario[] = isScenario(requested) ? [requested] : ALL_SCENARIOS;

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const parsed = parseEoa7702Config(JSON.parse(readFileSync(path.resolve(root, values.config), "utf8")));
if (!parsed.ok) throw new Error(`Invalid config: ${parsed.problems.join(", ")}`);
const config = parsed.config;
const t = config.policyTemplate;

const port = Number(values.port);
const anvil = spawn("anvil", ["--fork-url", "sepolia", "--port", String(port), "--chain-id", String(config.chainId), "--silent"], {
  cwd: root,
  env: process.env,
  stdio: "ignore",
});
const rpc = `http://127.0.0.1:${port}`;
const chain = { ...sepolia, rpcUrls: { default: { http: [rpc] } } };
const client = createPublicClient({ chain, transport: http(rpc) });
const test = createTestClient({ chain, mode: "anvil", transport: http(rpc) });
for (let i = 0; ; i++) {
  try {
    if ((await client.getChainId()) === config.chainId) break;
  } catch {
    if (i > 120) throw new Error("ANVIL_NOT_READY");
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
}

const spenderAbi = parseAbi(["function pause()", "function POLICY_HASH() view returns (bytes32)"]);
const falseTokenArtifact = JSON.parse(readFileSync(path.resolve(root, "out/FalseApproveToken.sol/FalseApproveToken.json"), "utf8"));
const falseTokenAbi = parseAbi(["function setAllowance(address owner, address spender, uint256 amount)"]);
const spenderErrorsAbi = parseAbi(["error PolicyPaused()", "error AllowanceInsufficient()", "error PolicyHashMismatch()", "error Permit2Expired()", "error Unauthorized()"]);
function decodeRevert(data: Hex): string {
  try {
    return decodeErrorResult({ abi: spenderErrorsAbi, data }).errorName;
  } catch {
    return `UNDECODED:${data.slice(0, 10)}`;
  }
}

const fakeSigner = privateKeyToAccount(generatePrivateKey());
await test.setStorageAt({ address: config.binding.paymaster, index: 1, value: pad(fakeSigner.address, { size: 32 }) });
const funder = privateKeyToAccount(generatePrivateKey());
await test.setBalance({ address: funder.address, value: parseEther("10") });
const wallet = createWalletClient({ account: funder, chain, transport: http(rpc) });

async function send(to: Address, data: Hex, extra: Record<string, unknown> = {}) {
  const hash = await wallet.sendTransaction({ to, data, gas: 3_000_000n, ...extra });
  return client.waitForTransactionReceipt({ hash });
}

async function deployFalseToken(): Promise<Address> {
  const hash = await wallet.deployContract({ abi: falseTokenArtifact.abi, bytecode: falseTokenArtifact.bytecode.object, gas: 2_000_000n });
  const receipt = await client.waitForTransactionReceipt({ hash });
  if (receipt.contractAddress === null || receipt.contractAddress === undefined) throw new Error("FALSE_TOKEN_DEPLOY_FAILED");
  return receipt.contractAddress;
}

const ambireOpTypes = {
  Transaction: [
    { name: "to", type: "address" },
    { name: "value", type: "uint256" },
    { name: "data", type: "bytes" },
  ],
  Ambire4337AccountOp: [
    { name: "account", type: "address" },
    { name: "chainId", type: "uint256" },
    { name: "nonce", type: "uint256" },
    { name: "initCode", type: "bytes" },
    { name: "accountGasLimits", type: "bytes32" },
    { name: "preVerificationGas", type: "uint256" },
    { name: "gasFees", type: "bytes32" },
    { name: "paymasterAndData", type: "bytes" },
    { name: "callData", type: "bytes" },
    { name: "calls", type: "Transaction[]" },
    { name: "hash", type: "bytes32" },
  ],
} as const;

interface AmbireOpFields {
  nonce: bigint;
  accountGasLimits: Hex;
  preVerificationGas: bigint;
  gasFees: Hex;
  paymasterAndData: Hex;
  callData: Hex;
  calls: readonly { to: Address; value: bigint; data: Hex }[];
}

/** AmbireAccount7702 Unprotected-mode UserOp signature: EIP-712 Ambire4337AccountOp ++ 0x00. */
async function ambireSignature(owner: PrivateKeyAccount, op: AmbireOpFields, userOpHash: Hex): Promise<Hex> {
  const signature = await owner.signTypedData({
    domain: { name: "Ambire", version: "1", chainId: config.chainId, verifyingContract: owner.address, salt: pad("0x00", { size: 32 }) },
    types: ambireOpTypes,
    primaryType: "Ambire4337AccountOp",
    message: {
      account: owner.address,
      chainId: BigInt(config.chainId),
      nonce: op.nonce,
      initCode: "0x",
      accountGasLimits: op.accountGasLimits,
      preVerificationGas: op.preVerificationGas,
      gasFees: op.gasFees,
      paymasterAndData: op.paymasterAndData,
      callData: op.callData,
      calls: op.calls,
      hash: userOpHash,
    },
  });
  return concat([signature, "0x00"]);
}

async function runScenario(name: Scenario) {
  const owner = privateKeyToAccount(generatePrivateKey());
  const token = name === "T2" ? t.token : await deployFalseToken();
  const now = (await client.getBlock({ blockTag: "latest" })).timestamp;
  const policy: Level3Policy = {
    owner: owner.address,
    token,
    permit2: config.binding.permit2,
    treasury: t.treasury,
    operator: t.operator,
    guardian: t.guardian,
    maxPerOperation: t.maxPerOperation,
    maxPerDay: t.maxPerDay,
    lifetimeBudget: t.lifetimeBudget,
    expiration: direct4337PolicyExpiration(now, t.policyTtlSeconds),
    mode: "STANDING",
    permittedOperations: `0x${t.permittedOperations.slice(2).toLowerCase()}`,
    version: t.version,
  };
  const salt = eoa7702SpenderSalt(config.chainId, owner.address, t.version);
  const spender = await client.readContract({ address: config.policyFactory.address, abi: level3PolicyFactoryAbi, functionName: "predictAddress", args: [level3PolicyTuple(policy), salt] });
  await send(config.policyFactory.address, encodeFunctionData({ abi: level3PolicyFactoryAbi, functionName: "deploy", args: [level3PolicyTuple(policy), salt] }));
  const policyHash = await client.readContract({ address: spender, abi: spenderAbi, functionName: "POLICY_HASH" });
  if (policyHash !== hashLevel3PolicyStruct(policy)) throw new Error("POLICY_HASH_MISMATCH");
  if (name === "T3b") await send(token, encodeFunctionData({ abi: falseTokenAbi, functionName: "setAllowance", args: [owner.address, config.binding.permit2, 2n * t.lifetimeBudget] }));
  if (name === "T2") {
    await test.impersonateAccount({ address: t.guardian });
    await test.setBalance({ address: t.guardian, value: parseEther("1") });
    const guardianWallet = createWalletClient({ account: t.guardian, chain, transport: http(rpc) });
    await client.waitForTransactionReceipt({ hash: await guardianWallet.sendTransaction({ to: spender, data: encodeFunctionData({ abi: spenderAbi, functionName: "pause" }) }) });
    await test.stopImpersonatingAccount({ address: t.guardian });
  }

  const currentErc20Allowance = await client.readContract({ address: token, abi: erc20Abi, functionName: "allowance", args: [owner.address, config.binding.permit2] });
  const calls = level3ActivationSequence({ policy, spender, approvedAmount: t.lifetimeBudget, permit2Expiration: BigInt(policy.expiration), currentErc20Allowance, policyHash });
  const block = await client.getBlock({ blockTag: "latest" });
  const maxPriorityFeePerGas = 1_000_000_000n;
  const op = {
    sender: owner.address,
    nonce: await client.readContract({ address: config.binding.entryPoint, abi: entryPoint07Abi, functionName: "getNonce", args: [owner.address, 0n] }),
    callData: encodeAmbireExecuteBySender(calls),
    callGasLimit: 800_000n,
    verificationGasLimit: 400_000n,
    preVerificationGas: 80_000n,
    maxFeePerGas: (block.baseFeePerGas ?? 1_000_000_000n) * 2n + maxPriorityFeePerGas,
    maxPriorityFeePerGas,
    paymasterVerificationGasLimit: 60_000n,
    paymasterPostOpGasLimit: 0n,
  };
  const validUntil = Number(block.timestamp + 600n);
  const paymasterSignature = await fakeSigner.signMessage({ message: { raw: sponsorPaymasterHash({ op, chainId: config.chainId, paymaster: config.binding.paymaster, validUntil, validAfter: 0 }) } });
  const paymasterData = encodeSponsorPaymasterData({ validUntil, validAfter: 0, signature: paymasterSignature });
  const paymasterAndData = concat([config.binding.paymaster, packUint128Pair(op.paymasterVerificationGasLimit, op.paymasterPostOpGasLimit), paymasterData]);
  const userOpHash = sponsoredUserOperationHash({ op, paymaster: config.binding.paymaster, paymasterData, entryPoint: config.binding.entryPoint, chainId: config.chainId });
  const accountGasLimits = packUint128Pair(op.verificationGasLimit, op.callGasLimit);
  const gasFees = packUint128Pair(op.maxPriorityFeePerGas, op.maxFeePerGas);
  const signature = await ambireSignature(owner, { nonce: op.nonce, accountGasLimits, preVerificationGas: op.preVerificationGas, gasFees, paymasterAndData, callData: op.callData, calls }, userOpHash);
  const authorization = await owner.signAuthorization({ address: config.binding.delegateImplementation, chainId: config.chainId, nonce: 0 });

  const target = { owner: owner.address, token, permit2: config.binding.permit2, spender, entryPoint: config.binding.entryPoint, delegateImplementation: config.binding.delegateImplementation };
  const before = await readEoa7702Snapshot(client, target);
  const receipt = await send(
    config.binding.entryPoint,
    encodeFunctionData({
      abi: entryPoint07Abi,
      functionName: "handleOps",
      args: [[{ sender: owner.address, nonce: op.nonce, initCode: "0x", callData: op.callData, accountGasLimits, preVerificationGas: op.preVerificationGas, gasFees, paymasterAndData, signature }], funder.address],
    }),
    { authorizationList: [authorization] },
  );
  const after = await readEoa7702Snapshot(client, target, receipt.blockNumber);
  let success: boolean | null = null;
  let actualGasUsed: string | null = null;
  let actualGasCost: string | null = null;
  let revertReason: Hex | null = null;
  for (const entry of receipt.logs) {
    if (!isAddressEqual(entry.address, config.binding.entryPoint)) continue;
    const [first, ...rest] = entry.topics;
    if (first === undefined) continue;
    const decoded = decodeEventLog({ abi: entryPoint07Abi, data: entry.data, topics: [first, ...rest], strict: false });
    if (decoded.eventName === "UserOperationEvent" && decoded.args.userOpHash === userOpHash) {
      success = decoded.args.success ?? null;
      actualGasUsed = decoded.args.actualGasUsed?.toString() ?? null;
      actualGasCost = decoded.args.actualGasCost?.toString() ?? null;
    }
    if (decoded.eventName === "UserOperationRevertReason" && decoded.args.userOpHash === userOpHash) revertReason = decoded.args.revertReason ?? null;
  }
  const revertError = revertReason === null ? null : decodeRevert(revertReason);
  const delegated = classifyEoa7702Code(after.delegation.code, config.binding.delegateImplementation).kind === "AMBIRE_DELEGATED";
  const businessUnchanged = !after.business.activated && after.business.erc20Allowance === before.business.erc20Allowance && after.business.permit2Amount === 0n;
  const expected =
    name === "T3b"
      ? success === true && delegated && after.business.activated && after.business.erc20Allowance === 2n * t.lifetimeBudget
      : success === false && delegated && businessUnchanged && revertError === (name === "T2" ? "PolicyPaused" : "AllowanceInsufficient");
  const summarize = (s: typeof before) => ({
    delegation: { state: classifyEoa7702Code(s.delegation.code, config.binding.delegateImplementation).kind, eoaNonce: s.delegation.eoaNonce, entryPointNonce: s.delegation.entryPointNonce.toString() },
    business: { erc20Allowance: s.business.erc20Allowance.toString(), permit2Amount: s.business.permit2Amount.toString(), activated: s.business.activated, paused: s.business.paused },
  });
  return {
    scenario: name,
    expectation:
      name === "T2"
        ? "guardian paused the spender before submission: batch reverts, delegation stays, business unchanged"
        : name === "T3a"
          ? "approve returns false with zero prior allowance: activateByOwner refuses, batch reverts, delegation stays"
          : "approve returns false over a 2x prior allowance: activation still succeeds (unsupported-token counter-example)",
    pass: expected,
    owner: owner.address,
    ownerEth: (await client.getBalance({ address: owner.address })).toString(),
    token,
    spender,
    txHash: receipt.transactionHash,
    txStatus: receipt.status,
    userOpSuccess: success,
    actualGasUsed,
    actualGasCost,
    handleOpsGasUsed: receipt.gasUsed.toString(),
    revertReason,
    revertError,
    before: summarize(before),
    after: summarize(after),
  };
}

const results = [];
try {
  for (const name of scenarios) {
    const result = await runScenario(name);
    log({ event: "level3-eoa7702-selfsigned-result", scenario: result.scenario, pass: result.pass, userOpSuccess: result.userOpSuccess, revertError: result.revertError });
    results.push(result);
  }
} finally {
  anvil.kill();
}
const dir = path.resolve(root, "work", "level3-eoa7702-selfsigned");
mkdirSync(dir, { recursive: true });
const file = path.join(dir, `${new Date().toISOString().replace(/[:.]/g, "-")}.json`);
writeFileSync(
  file,
  JSON.stringify(
    { scope: "LOCAL anvil fork of Sepolia; real fork contracts; paymaster signer slot overridden on the fork; NOT wallet or bundler evidence", generationId: config.generationId, results },
    null,
    2,
  ),
);
log({ event: "level3-eoa7702-selfsigned-done", evidence: path.relative(root, file), pass: results.every((r) => r.pass) });
process.exit(results.every((r) => r.pass) ? 0 : 1);
