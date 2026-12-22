# Patched Alto 0.0.21 for local safe-mode validation

**Scope: local development only.** Results obtained with this bundler are labelled "local, patched Alto"
and never replace the Sepolia E2E through the hosted bundler. Mainnet: `NOT APPROVED`.

## Why a patch

`@pimlico/alto` 0.0.21 (latest release on 2026-10-19; the `main` snapshot `0.0.0-main.20261013T112709`
has byte-identical `SafeValidator.js` and `BundlerCollectorTracerV07.js`) refuses every EntryPoint v0.7
user operation in safe mode:

- `SafeValidator.getValidationResultWithTracerV07` traces `PimlicoSimulations.simulateValidation`, which calls
  `EntryPoint.delegateAndRevert(entryPointSimulations, simulateValidation(queued, op))`. The EntryPoint always
  reverts with `DelegateAndRevert(bool success, bytes ret)`.
- Upstream decodes that last traced frame with `decodeErrorResult({ abi: pimlicoSimulationsAbi })` and expects a
  `ValidationResult` error. `pimlicoSimulationsAbi` defines **no errors at all**, so decoding always throws
  `AbiErrorSignatureNotFoundError` (`0x99410554`): legitimate operations are refused, and invalid ones are refused
  only by that accident, not by a validation result.
- The unsafe path (`gasEstimations07.simulateValidation`) decodes the same contract's *return value*, which is
  consistent with the contract; only the safe-mode decoding is wrong.

## What the patch changes (and what it does not)

`patches/alto-0.0.21-safe-validator-v07.patch`:

- adds `esm/rpc/validation/decodeTracedValidationResultV07.js`, a strict decoder;
- replaces the broken decoding block in `SafeValidator.js` with one call to it.

The decoder refuses (as an `RpcError`) everything except a successful, well-formed result:

1. the first traced frames must be `PimlicoSimulations -> EntryPoint.delegateAndRevert` and
   `EntryPoint -> EntryPointSimulations.simulateValidation(PackedUserOperation[],PackedUserOperation)` (`0xaec321fb`);
2. the last frame must revert with exactly `DelegateAndRevert(bool,bytes)` (canonical re-encoding required:
   trailing bytes, truncation, unknown selectors are refused);
3. `ret` must equal the delegated frame's own output (cross-check);
4. `success == false` is refused with the EntryPoint reason (`FailedOp` / `FailedOpWithRevert`, e.g. AA24 ->
   `InvalidSignature`, AA31 -> `PaymasterDepositTooLow`); unrecognised inner data is refused too;
5. `success == true` must decode (and canonically re-encode) as `IEntryPointSimulations.ValidationResult`.

**Unchanged:** the JS tracer (`BundlerCollectorTracerV07.js`), the ERC-7562 rule checks
(`tracerResultParserV07`), signature-failure checks, validity-window checks, stake/reputation logic.
Account-controlled code runs at call depth >= 4 and cannot set the tracer's `stopCollecting` flag (that check is
depth-3 only), so it cannot forge the frames the decoder reads.

Known fail-closed limitation: the tracer truncates frame output to 4000 hex characters; a result longer than that
(e.g. a very large `paymasterContext`) fails canonical decoding and is refused.

## Reproducible install (WSL Ubuntu)

```bash
bash tools/alto/install-patched-alto.sh      # -> /opt/alto-0.0.21-patched
```

The script uses the committed `package.json` / `package-lock.json` (`npm ci`), checks the Alto tarball
integrity `sha512-gLLGv56o…63A==` and version, checks the pristine `SafeValidator.js` hash, applies the patch and
checks the patched hashes (`SHA256SUMS`). Any mismatch, missing file or empty checksum refuses the install.

## Verification

```bash
ALTO_PATCHED_DIR=/opt/alto-0.0.21-patched node --test tools/alto/test/decodeTracedValidationResultV07.test.mjs
```

11 decoder tests, including a real trace captured from Anvil 1.8.5 + this Alto
(`test/fixtures/tracer-result-valid-anvil.json`). A mutation that stops refusing inner failures makes 3 of them fail.

Chain-level before/after and negative evidence: `npx tsx scripts/level3AltoPatchEvidence.ts` against
`L3_BASELINE_ALTO=1 bash scripts/level3-local-stack.sh` (patched on :4337, unpatched on :4338). Result of
2026-10-19 (`work/level3-alto-patch-evidence/2026-10-19T08-49-52-340Z/evidence.json`):

| Case | Unpatched 0.0.21 | Patched |
| --- | --- | --- |
| P0 legitimate operation (identical params, sha256 `7a66de17…5c80`) | refused: `0x99410554 not found on ABI` | accepted, included, `CONFIRMED` |
| N1 wrong controller signature | — | refused `-32507 AA24 signature error` |
| N2 sponsorship already expired | — | refused `-32503 expires too soon` |
| N3 ERC-7562: unstaked paymaster reads its storage | — | refused `-32502 unstaked paymaster accessed paymaster slot …01` |
| N4 paymaster without deposit (inner revert) | — | refused `-32508 AA31 paymaster deposit too low` |

Timestamp anomaly (kept as recorded): the evidence file's `startedAt` is `2026-10-19T02:51:19.852Z` while the
run's own log lines start at `08:49:31Z` and `finishedAt` is `08:52:40Z`. **Cause not confirmed**; a host
sleep/suspend between process start and setup is only a guess. The case results do not depend on wall-clock
duration, but the recorded times are not corrected or reinterpreted.

## Upstream report (draft)

> **Safe mode refuses every EntryPoint v0.7 user operation (0.0.21 and main 20261013).**
> `getValidationResultWithTracerV07` takes the last traced frame (the `EntryPoint.delegateAndRevert` frame, which
> reverts with `DelegateAndRevert(bool,bytes)`) and decodes it with `decodeErrorResult({ abi: pimlicoSimulationsAbi })`,
> expecting a `ValidationResult` error. `pimlicoSimulationsAbi` has no error entries, so this always throws
> `AbiErrorSignatureNotFoundError` (`0x99410554`). The unsafe path decodes the same call's return value correctly.
> Reproduced on Anvil 1.8.5 (Linux, JS tracer) forking Sepolia; a strict decoding of `DelegateAndRevert` -> inner
> `ValidationResult` fixes it while ERC-7562 checks keep refusing invalid operations.
