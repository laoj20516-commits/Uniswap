/**
 * Read-only check that the stub paymaster data the observation endpoint returns is well formed but
 * rejected: the deployed SponsoredPlanPaymaster must answer SIG_VALIDATION_FAILED (no revert) for
 * STUB_SIGNATURE, and revert for malformed data. Uses eth_call with `from` = EntryPoint v0.7 against
 * the real Sepolia bytecode; nothing is signed with a sponsor key and nothing is broadcast.
 *
 *   npx tsx scripts/level3StubSignatureCheck.ts [--log work/level3-ambire-7677/<file>.jsonl]
 */
import "dotenv/config";
import { readFileSync } from "node:fs";
import { parseArgs } from "node:util";
import { concat, createPublicClient, decodeFunctionResult, encodeFunctionData, getAddress, http, pad, parseAbi, slice, toHex, type Hex } from "viem";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { STUB_SIGNATURE, encodeSponsorPaymasterData } from "../src/sponsored/userOperation.js";

const ENTRY_POINT = getAddress("0x0000000071727De22E5E9d8BAf0edAc6f37da032");
const PAYMASTER = getAddress("0x12071F2D32bBD1D9715af3D6A097FD538b9f68dC");
const VERIFICATION_GAS = 60_000n;
const POST_OP_GAS = 0n;
const abi = parseAbi([
  "struct PackedUserOperation { address sender; uint256 nonce; bytes initCode; bytes callData; bytes32 accountGasLimits; uint256 preVerificationGas; bytes32 gasFees; bytes paymasterAndData; bytes signature; }",
  "function validatePaymasterUserOp(PackedUserOperation userOp, bytes32 userOpHash, uint256 maxCost) returns (bytes context, uint256 validationData)",
  "function verifyingSigner() view returns (address)",
]);

const { values } = parseArgs({ options: { log: { type: "string" } } });
type Gas = { callGas: bigint; verificationGas: bigint; preVerificationGas: bigint; maxFee: bigint; maxPriority: bigint };
const fromLog = (): { sender: Hex; nonce: bigint; callData: Hex; gas: Gas } | null => {
  if (!values.log) return null;
  const lines = readFileSync(values.log, "utf8").trim().split("\n").map((l) => JSON.parse(l));
  const req = lines.find((l) => l.request && l.request.method === "pm_getPaymasterStubData" && l.request.params[0].callGasLimit !== "0x00");
  if (!req) return null;
  const op = req.request.params[0];
  return {
    sender: getAddress(op.sender),
    nonce: BigInt(op.nonce),
    callData: op.callData,
    gas: {
      callGas: BigInt(op.callGasLimit),
      verificationGas: BigInt(op.verificationGasLimit),
      preVerificationGas: BigInt(op.preVerificationGas),
      maxFee: BigInt(op.maxFeePerGas),
      maxPriority: BigInt(op.maxPriorityFeePerGas),
    },
  };
};
const sample = fromLog() ?? {
  sender: getAddress("0xFe0694ccA62b46B17fdaBBF46Fd86BE2E4eFa640"),
  nonce: 0n,
  callData: "0x",
  gas: { callGas: 275_767n, verificationGas: 209_902n, preVerificationGas: 57_754n, maxFee: 1_157_097_154n, maxPriority: 1_157_097_132n },
};
const { callGas, verificationGas, preVerificationGas, maxFee, maxPriority } = sample.gas;
const packed = (high: bigint, low: bigint): Hex => concat([pad(toHex(high), { size: 16 }), pad(toHex(low), { size: 16 })]);
const validUntil = Math.floor(Date.now() / 1000) + 600;
const paymasterAndData = (data: Hex): Hex =>
  concat([PAYMASTER, pad(toHex(VERIFICATION_GAS), { size: 16 }), pad(toHex(POST_OP_GAS), { size: 16 }), data]);
const op = (data: Hex) => ({
  sender: sample.sender,
  nonce: sample.nonce,
  initCode: "0x" as Hex,
  callData: sample.callData,
  accountGasLimits: packed(verificationGas, callGas),
  preVerificationGas,
  gasFees: packed(maxPriority, maxFee),
  paymasterAndData: paymasterAndData(data),
  signature: "0x" as Hex,
});

const url = process.env.SEPOLIA_RPC_URL ?? process.env.RPC_URL;
if (!url) throw new Error("no RPC configured");
const client = createPublicClient({ transport: http(url) });

async function validate(label: string, data: Hex) {
  try {
    const raw = await client.call({
      account: ENTRY_POINT,
      to: PAYMASTER,
      data: encodeFunctionData({ abi, functionName: "validatePaymasterUserOp", args: [op(data), pad("0x00", { size: 32 }), 10n ** 15n] }),
    });
    if (!raw.data) return { label, reverted: false, error: "EMPTY_RESULT" };
    const [, validationData] = decodeFunctionResult({ abi, functionName: "validatePaymasterUserOp", data: raw.data });
    const aggregator = validationData & ((1n << 160n) - 1n);
    return {
      label,
      reverted: false,
      sigFailed: aggregator === 1n,
      validUntil: Number((validationData >> 160n) & ((1n << 48n) - 1n)),
      validAfter: Number(validationData >> 208n),
    };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return { label, reverted: true, reason: (message.split("\n")[0] ?? "").replace(/https?:\/\/\S+/g, "<redacted-url>") };
  }
}

const randomSigner = privateKeyToAccount(generatePrivateKey());
const wrongSignerSignature = await randomSigner.signMessage({ message: { raw: pad("0x01", { size: 32 }) } });
const results = [
  await validate("stub (STUB_SIGNATURE)", encodeSponsorPaymasterData({ validUntil, validAfter: 0, signature: STUB_SIGNATURE })),
  await validate("control: recoverable signature from a random key", encodeSponsorPaymasterData({ validUntil, validAfter: 0, signature: wrongSignerSignature })),
  await validate("control: 64-byte signature (wrong length)", slice(encodeSponsorPaymasterData({ validUntil, validAfter: 0, signature: STUB_SIGNATURE }), 0, 128)),
  await validate("control: validUntil = 0", encodeSponsorPaymasterData({ validUntil: 0, validAfter: 0, signature: STUB_SIGNATURE })),
];
const expected = [
  results[0]?.reverted === false && results[0].sigFailed === true,
  results[1]?.reverted === false && results[1].sigFailed === true,
  results[2]?.reverted === true,
  results[3]?.reverted === true,
];
console.log(
  JSON.stringify(
    {
      paymaster: PAYMASTER,
      verifyingSigner: await client.readContract({ address: PAYMASTER, abi, functionName: "verifyingSigner" }),
      sampleFrom: values.log ?? "built-in sample",
      stubSignature: STUB_SIGNATURE,
      results,
      verdict: expected.every(Boolean) ? "STUB_REJECTED_WITHOUT_REVERT" : "UNEXPECTED",
    },
    null,
    2,
  ),
);
process.exit(expected.every(Boolean) ? 0 : 1);
