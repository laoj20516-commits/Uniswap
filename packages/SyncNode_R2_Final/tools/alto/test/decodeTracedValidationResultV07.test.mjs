// Unit tests for the patched strict decoder, run against the installed patched Alto:
//   ALTO_PATCHED_DIR=/opt/alto-0.0.21-patched node --test tools/alto/test/
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const ALTO_DIR = join(process.env.ALTO_PATCHED_DIR ?? "/opt/alto-0.0.21-patched", "node_modules");
const viem = await import(join(ALTO_DIR, "viem/_esm/index.js"));
const { entryPoint07Abi } = await import(join(ALTO_DIR, "viem/_esm/account-abstraction/index.js"));
const alto = join(ALTO_DIR, "@pimlico/alto/esm");
const { decodeTracedValidationResultV07, delegateAndRevertAbi } = await import(join(alto, "rpc/validation/decodeTracedValidationResultV07.js"));
const { pimlicoSimulationsAbi, ERC7769Errors } = await import(join(alto, "types/index.js"));

const PIMLICO = "0x4498029a815ab355b6f8eb3491511ad56463e0ea";
const ENTRY_POINT = "0x0000000071727de22e5e9d8baf0edac6f37da032";
const SIMULATIONS = "0x57c27517d110afa17ad66e44c13a76f2cb3a822c";
const ACCOUNT = "0xc50d545b73b557f08e8014a47719c4786e86634a";
const args = { pimlicoSimulationsAddress: PIMLICO, entryPoint: ENTRY_POINT, entryPointSimulationsAddress: SIMULATIONS };

const stake = { stake: 0n, unstakeDelaySec: 0n };
const validationResult = {
  returnInfo: { preOpGas: 90_000n, prefund: 10n ** 15n, accountValidationData: 0n, paymasterValidationData: 0n, paymasterContext: "0x" },
  senderInfo: stake,
  factoryInfo: stake,
  paymasterInfo: { stake: 10n ** 18n, unstakeDelaySec: 86_400n },
  aggregatorInfo: { aggregator: "0x0000000000000000000000000000000000000000", stakeInfo: stake },
};
const ret = viem.encodeFunctionResult({ abi: pimlicoSimulationsAbi, functionName: "simulateValidation", result: validationResult });
const wrap = (success, inner) =>
  viem.encodeErrorResult({ abi: delegateAndRevertAbi, errorName: "DelegateAndRevert", args: [success, inner] });
const failedOp = (reason) => viem.encodeErrorResult({ abi: entryPoint07Abi, errorName: "FailedOp", args: [0n, reason] });

function trace({ inner = ret, outerData = wrap(true, inner), delegatedExitData = inner, outer = {}, delegated = {} } = {}) {
  return {
    calls: [
      { type: "CALL", from: PIMLICO, to: ENTRY_POINT, method: "0x850aaf62", ...outer },
      { type: "DELEGATECALL", from: ENTRY_POINT, to: SIMULATIONS, method: "0xaec321fb", ...delegated },
      { type: "CALL", from: ENTRY_POINT, to: ACCOUNT, method: "0x19822f7c" },
      { type: "RETURN", gasUsed: 8971, data: `0x${"00".repeat(32)}` },
      { type: "RETURN", gasUsed: 0, data: inner },
      { type: "REVERT", gasUsed: 180_381, data: delegatedExitData },
      { type: "REVERT", gasUsed: 186_006, data: outerData },
    ],
  };
}
const refusedWith = (fn, pattern, code = ERC7769Errors.SimulateValidation) =>
  assert.throws(fn, (error) => pattern.test(error.message) && error.code === code);

test("decodes a successful, canonically encoded ValidationResult", () => {
  const decoded = decodeTracedValidationResultV07({ tracerResult: trace(), ...args });
  assert.equal(decoded.returnInfo.preOpGas, 90_000n);
  assert.equal(decoded.paymasterInfo.unstakeDelaySec, 86_400n);
});

test("refuses an inner AA24 signature failure with the EntryPoint reason and InvalidSignature", () => {
  const inner = failedOp("AA24 signature error");
  refusedWith(() => decodeTracedValidationResultV07({ tracerResult: trace({ inner, outerData: wrap(false, inner) }), ...args }), /AA24/, ERC7769Errors.InvalidSignature);
});

test("refuses an inner AA31 deposit failure as PaymasterDepositTooLow", () => {
  const inner = failedOp("AA31 paymaster deposit too low");
  refusedWith(() => decodeTracedValidationResultV07({ tracerResult: trace({ inner, outerData: wrap(false, inner) }), ...args }), /AA31/, ERC7769Errors.PaymasterDepositTooLow);
});

test("refuses an inner revert with unrecognised data", () => {
  const inner = "0xdeadbeef";
  refusedWith(() => decodeTracedValidationResultV07({ tracerResult: trace({ inner, outerData: wrap(false, inner) }), ...args }), /unrecognised/);
});

test("refuses success with an empty or malformed result", () => {
  for (const inner of ["0x", "0x1234", `${ret.slice(0, ret.length - 64)}`]) {
    refusedWith(() => decodeTracedValidationResultV07({ tracerResult: trace({ inner, outerData: wrap(true, inner) }), ...args }), /malformed|canonically|missing/);
  }
});

test("refuses trailing bytes after the DelegateAndRevert payload and after the result", () => {
  refusedWith(() => decodeTracedValidationResultV07({ tracerResult: trace({ outerData: `${wrap(true, ret)}00` }), ...args }), /canonically|not DelegateAndRevert/);
  const padded = `${ret}${"00".repeat(32)}`;
  refusedWith(() => decodeTracedValidationResultV07({ tracerResult: trace({ inner: padded, outerData: wrap(true, padded) }), ...args }), /canonically/);
});

test("refuses a truncated payload (tracer output cap) and an unknown error selector", () => {
  refusedWith(() => decodeTracedValidationResultV07({ tracerResult: trace({ outerData: wrap(true, ret).slice(0, 400) }), ...args }), /not DelegateAndRevert|canonically/);
  refusedWith(() => decodeTracedValidationResultV07({ tracerResult: trace({ outerData: `0x99410555${wrap(true, ret).slice(10)}` }), ...args }), /not DelegateAndRevert/);
});

test("refuses when the outermost recorded frame did not revert", () => {
  const t = trace();
  t.calls[t.calls.length - 1].type = "RETURN";
  refusedWith(() => decodeTracedValidationResultV07({ tracerResult: t, ...args }), /did not revert/);
});

test("refuses a trace that is not PimlicoSimulations -> EntryPoint.delegateAndRevert -> simulations", () => {
  refusedWith(() => decodeTracedValidationResultV07({ tracerResult: trace({ outer: { from: ACCOUNT } }), ...args }), /does not start/);
  refusedWith(() => decodeTracedValidationResultV07({ tracerResult: trace({ outer: { to: ACCOUNT } }), ...args }), /does not start/);
  refusedWith(() => decodeTracedValidationResultV07({ tracerResult: trace({ outer: { method: "0x12345678" } }), ...args }), /does not start/);
  refusedWith(() => decodeTracedValidationResultV07({ tracerResult: trace({ delegated: { to: ACCOUNT } }), ...args }), /did not delegate/);
  refusedWith(() => decodeTracedValidationResultV07({ tracerResult: trace({ delegated: { method: "0xc3bce009" } }), ...args }), /did not delegate/);
  refusedWith(() => decodeTracedValidationResultV07({ tracerResult: { calls: [] }, ...args }), /incomplete/);
});

test("refuses a DelegateAndRevert payload that differs from the delegated call's own result", () => {
  const other = viem.encodeFunctionResult({
    abi: pimlicoSimulationsAbi,
    functionName: "simulateValidation",
    result: { ...validationResult, returnInfo: { ...validationResult.returnInfo, accountValidationData: 1n } },
  });
  refusedWith(() => decodeTracedValidationResultV07({ tracerResult: trace({ delegatedExitData: other }), ...args }), /does not match/);
});

const fixture = join(dirname(fileURLToPath(import.meta.url)), "fixtures", "tracer-result-valid-anvil.json");
test("decodes the real trace captured from Anvil 1.8.5 + Alto 0.0.21 safe mode", { skip: !existsSync(fixture) }, () => {
  const real = JSON.parse(readFileSync(fixture, "utf8"));
  const meta = real.__capture;
  const decoded = decodeTracedValidationResultV07({
    tracerResult: real,
    pimlicoSimulationsAddress: meta.pimlicoSimulationsAddress,
    entryPoint: meta.entryPoint,
    entryPointSimulationsAddress: meta.entryPointSimulationsAddress,
  });
  assert.ok(decoded.returnInfo.preOpGas > 0n);
});
