/**
 * Read-only check of a `level3-7702-sign-gate.html` report: is the wallet's signature over the
 * project-built PackedUserOperation exactly what MetaMask's EIP7702StatelessDeleGator would accept for
 * this EOA once upgraded? Simulated with an eth_call state override (EOA code = 7702 designator);
 * nothing is broadcast and the RPC URL is never printed.
 *
 *   npx tsx scripts/level3SignGateVerify.ts --file work/level3-sign-gate/report.json
 */
import "dotenv/config";
import { readFileSync } from "node:fs";
import { parseArgs } from "node:util";
import {
  createPublicClient,
  decodeFunctionResult,
  encodeFunctionData,
  getAddress,
  hashTypedData,
  http,
  isAddressEqual,
  parseAbi,
  recoverAddress,
  type Hex,
} from "viem";

const DELEGATOR = getAddress("0x63c0c19a282a1B52b07dD5a65b58948A07DAE32B");
const ENTRY_POINT = getAddress("0x0000000071727De22E5E9d8BAf0edAc6f37da032");
const ZERO32: Hex = `0x${"00".repeat(32)}`;
const abi = parseAbi([
  "struct PackedUserOperation { address sender; uint256 nonce; bytes initCode; bytes callData; bytes32 accountGasLimits; uint256 preVerificationGas; bytes32 gasFees; bytes paymasterAndData; bytes signature; }",
  "function getPackedUserOperationTypedDataHash(PackedUserOperation userOp) view returns (bytes32)",
  "function isValidSignature(bytes32 hash, bytes signature) view returns (bytes4)",
]);

const { values } = parseArgs({ options: { file: { type: "string" } } });
if (!values.file) throw new Error("Usage: level3SignGateVerify.ts --file <report.json>");
const report = JSON.parse(readFileSync(values.file, "utf8"));
if (report?.variant === "control-impl") {
  console.log(
    JSON.stringify({
      verdict: "CONTROL_ONLY",
      status: report?.result?.status ?? null,
      note: "verifyingContract = DeleGator implementation: shows whether the wallet signs this typed data at all; never valid for the EOA, not sign-gate evidence",
    }),
  );
  process.exit(0);
}
if (report?.result?.status !== "signed") {
  console.log(JSON.stringify({ verdict: "NOT_SIGNED", status: report?.result?.status ?? null, message: report?.result?.message ?? null }));
  process.exit(0);
}

const account = getAddress(report.account);
const m = report.typedData.message;
const d = report.typedData.domain;
const checks: Record<string, boolean> = {
  domainIsDeleGator: d.name === "EIP7702StatelessDeleGator" && d.version === "1" && Number(d.chainId) === 11155111,
  verifyingContractIsEoa: isAddressEqual(d.verifyingContract, account),
  senderIsEoa: isAddressEqual(m.sender, account),
  entryPointV07: isAddressEqual(m.entryPoint, ENTRY_POINT),
  unexecutable:
    m.initCode === "0x" && m.callData === "0x" && m.paymasterAndData === "0x" &&
    m.accountGasLimits === ZERO32 && m.gasFees === ZERO32 && String(m.preVerificationGas) === "0",
};
const signature: Hex = report.result.signature;
const op = {
  sender: account,
  nonce: BigInt(m.nonce),
  initCode: "0x" as Hex,
  callData: "0x" as Hex,
  accountGasLimits: ZERO32,
  preVerificationGas: 0n,
  gasFees: ZERO32,
  paymasterAndData: "0x" as Hex,
  signature: "0x" as Hex,
};
const localDigest = hashTypedData({
  domain: { name: d.name, version: d.version, chainId: 11155111, verifyingContract: account },
  types: {
    PackedUserOperation: [
      { name: "sender", type: "address" },
      { name: "nonce", type: "uint256" },
      { name: "initCode", type: "bytes" },
      { name: "callData", type: "bytes" },
      { name: "accountGasLimits", type: "bytes32" },
      { name: "preVerificationGas", type: "uint256" },
      { name: "gasFees", type: "bytes32" },
      { name: "paymasterAndData", type: "bytes" },
      { name: "entryPoint", type: "address" },
    ],
  },
  primaryType: "PackedUserOperation",
  message: { ...op, entryPoint: ENTRY_POINT },
});

const url = process.env.SEPOLIA_RPC_URL ?? process.env.RPC_URL;
if (!url) throw new Error("no RPC configured");
const client = createPublicClient({ transport: http(url) });
const designator: Hex = `0xef0100${DELEGATOR.slice(2)}`;
const override = { [account]: { code: designator } };
const call = async (data: Hex): Promise<Hex> => {
  const raw: unknown = await client.request({ method: "eth_call", params: [{ to: account, data }, "latest", override] });
  if (typeof raw !== "string" || !raw.startsWith("0x")) throw new Error("ETH_CALL_MALFORMED");
  return `0x${raw.slice(2)}`;
};
const onchainDigest = decodeFunctionResult({
  abi,
  functionName: "getPackedUserOperationTypedDataHash",
  data: await call(encodeFunctionData({ abi, functionName: "getPackedUserOperationTypedDataHash", args: [op] })),
});
const magic = decodeFunctionResult({
  abi,
  functionName: "isValidSignature",
  data: await call(encodeFunctionData({ abi, functionName: "isValidSignature", args: [onchainDigest, signature] })),
});
const recovered = await recoverAddress({ hash: onchainDigest, signature });
checks.digestMatchesDeleGator = onchainDigest === localDigest;
checks.recoversToEoa = isAddressEqual(recovered, account);
checks.deleGatorAcceptsSignature = magic === "0x1626ba7e";

const passed = Object.values(checks).every(Boolean);
console.log(
  JSON.stringify(
    {
      verdict: passed ? "SIGN_GATE_OPEN" : "SIGN_GATE_FAILED",
      walletVersion: report.walletVersion ?? null,
      account,
      localDigest,
      onchainDigest,
      recovered,
      isValidSignature: magic,
      checks,
      scope: "Sepolia eth_call with a state override (EOA code = 7702 designator); the EOA is not upgraded and nothing was broadcast",
    },
    null,
    2,
  ),
);
process.exit(passed ? 0 : 1);
