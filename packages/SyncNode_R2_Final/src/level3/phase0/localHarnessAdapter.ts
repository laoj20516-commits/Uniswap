/**
 * Local Phase 0 **harness** adapter for unit tests.
 *
 * Proves encoding / authorization binding / negative cases in-process.
 * It must **never** be registered into `LEVEL3_APPROVED_DELEGATE_IMPLEMENTATIONS`
 * and must not be used as MetaMask compatibility evidence.
 */
import {
  encodeAbiParameters,
  getAddress,
  hashMessage,
  keccak256,
  parseAbiParameters,
  recoverMessageAddress,
  stringToHex,
  type Address,
  type Hex,
} from "viem";
import {
  Level3UnsupportedError,
  assertOwnerIsExecutionAccount,
  type CanonicalCall,
  type Level3AccountAdapter,
  type PreparedOperation,
  type WalletAuthorization,
} from "../accountAdapter.js";
import { ACTIVATE_BY_OWNER_SELECTOR } from "../activation.js";

/** Distinct from any real MetaMask delegate; never add to formal allowlist. */
export const PHASE0_HARNESS_DELEGATE = "0xEeeeeEeeeEeEeeEeEeEeeEEEeeeeEeeeeeeeEEeE" as Address;

export interface Phase0HarnessOperation extends PreparedOperation {
  /** Harness-only nonce bound into the authorization message (not a chain UserOp nonce). */
  authorizationNonce: bigint;
}

/** Deterministic harness batch encoding — local test format only, not a wallet encoding. */
export function encodePhase0HarnessCalls(calls: readonly CanonicalCall[]): Hex {
  return encodeAbiParameters(
    parseAbiParameters("(address to, uint256 value, bytes data)[]"),
    [
      calls.map((call) => ({
        to: getAddress(call.to),
        value: call.value,
        data: call.data,
      })),
    ],
  );
}

export function harnessAuthorizationMessage(operation: Phase0HarnessOperation, encodedCalls: Hex): string {
  return [
    "Phase0HarnessAuthorization",
    `chainId=${operation.chainId}`,
    `owner=${getAddress(operation.owner)}`,
    `execution=${getAddress(operation.executionAccount)}`,
    `delegate=${getAddress(operation.delegateImplementation)}`,
    `entryPoint=${getAddress(operation.entryPoint)}`,
    `paymaster=${getAddress(operation.expectedPaymaster)}`,
    `nonce=${operation.authorizationNonce.toString()}`,
    `expiresAt=${operation.expiresAt}`,
    `calls=${encodedCalls}`,
  ].join("|");
}

export function harnessAuthorizationDigest(operation: Phase0HarnessOperation): Hex {
  const encoded = encodePhase0HarnessCalls(operation.calls);
  return keccak256(stringToHex(harnessAuthorizationMessage(operation, encoded)));
}

export function createPhase0LocalHarnessAdapter(args: {
  owner: Address;
  /** Address whose signature is accepted for harness verify (typically same as owner). */
  signerAddress: Address;
}): Level3AccountAdapter & {
  consumeAuthorizationDigest(digest: Hex): void;
  wasAuthorizationConsumed(digest: Hex): boolean;
} {
  const owner = getAddress(args.owner);
  const signerAddress = getAddress(args.signerAddress);
  const consumedDigests = new Set<string>();

  function asHarnessOp(operation: PreparedOperation): Phase0HarnessOperation {
    const nonce = (operation as Phase0HarnessOperation).authorizationNonce;
    if (typeof nonce !== "bigint") {
      throw new Level3UnsupportedError("Harness operation requires authorizationNonce");
    }
    return { ...operation, authorizationNonce: nonce };
  }

  return {
    consumeAuthorizationDigest(digest: Hex) {
      consumedDigests.add(digest.toLowerCase());
    },
    wasAuthorizationConsumed(digest: Hex) {
      return consumedDigests.has(digest.toLowerCase());
    },
    async inspectAccount(requestedOwner, chainId) {
      const o = getAddress(requestedOwner);
      assertOwnerIsExecutionAccount(o, o);
      return {
        owner: o,
        executionAccount: o,
        chainId,
        // Formal support stays unsupported; harness never flips the real gate.
        support: "unsupported",
        delegateImplementation: PHASE0_HARNESS_DELEGATE,
        entryPoint: null,
        reason:
          "Phase 0 local harness only — formal Level 3 support remains unsupported until MetaMask evidence + allowlist",
        needsDelegationSetup: false,
      };
    },
    encodeCalls(calls) {
      return encodePhase0HarnessCalls(calls);
    },
    async prepareAuthorization(operation) {
      assertOwnerIsExecutionAccount(operation.owner, operation.executionAccount);
      if (getAddress(operation.owner) !== owner) {
        throw new Level3UnsupportedError("Harness adapter is bound to a different owner");
      }
      const harnessOp = asHarnessOp(operation);
      const encoded = encodePhase0HarnessCalls(harnessOp.calls);
      return {
        kind: "typedData",
        payload: {
          harness: true,
          message: harnessAuthorizationMessage(harnessOp, encoded),
          encodedCalls: encoded,
          authorizationNonce: harnessOp.authorizationNonce.toString(),
        },
        message: "Sign harness authorization (local tests only; not MetaMask)",
      };
    },
    async verifyAuthorization(operation, authorization: WalletAuthorization) {
      assertOwnerIsExecutionAccount(operation.owner, operation.executionAccount);
      if (getAddress(operation.owner) !== owner) {
        throw new Level3UnsupportedError("Harness owner mismatch");
      }
      if (typeof authorization.raw !== "string" || !authorization.raw.startsWith("0x")) {
        throw new Level3UnsupportedError("Harness expects hex signature");
      }
      const harnessOp = asHarnessOp(operation);
      const digest = harnessAuthorizationDigest(harnessOp);
      if (consumedDigests.has(digest.toLowerCase())) {
        throw new Level3UnsupportedError("Harness authorization replay rejected");
      }
      const encoded = encodePhase0HarnessCalls(harnessOp.calls);
      const message = harnessAuthorizationMessage(harnessOp, encoded);
      const recovered = await recoverMessageAddress({
        message,
        signature: authorization.raw as Hex,
      });
      if (getAddress(recovered) !== signerAddress) {
        throw new Level3UnsupportedError("Harness signature recovery mismatch");
      }
      if (harnessOp.calls.length === 3) {
        const activate = harnessOp.calls[2];
        if (
          activate === undefined ||
          activate.data.slice(0, 10).toLowerCase() !== ACTIVATE_BY_OWNER_SELECTOR.toLowerCase()
        ) {
          throw new Level3UnsupportedError("Harness activation batch selector mismatch");
        }
      }
      consumedDigests.add(digest.toLowerCase());
    },
  };
}

/** Hash used only so tests can personal_sign without importing wallet clients twice. */
export function harnessMessageDigest(message: string): Hex {
  return hashMessage(message);
}
