/**
 * Level 3 MetaMask / EIP-7702 account adapter (Phase 0 gate).
 *
 * This module does **not** claim MetaMask compatibility. Allowlisting requires the full
 * evidence set in `docs/LEVEL3_V6_2.md` (delegate code/upgrade authority, real wallet
 * signature + batch encoding, owner==executionAccount, EntryPoint/Paymaster success,
 * negative cases, backend success/failure/UNKNOWN) — **not** merely “7702 delegation can
 * be set”. Local private-key tests never count.
 *
 * `validateLevel3Sponsorship` is separate from Stub→estimate→Final→send wiring.
 */
import { getAddress, type Address, type Hex } from "viem";

export type Level3WalletSupport = "supported" | "unsupported" | "unknown";

export interface CanonicalCall {
  to: Address;
  value: bigint;
  data: Hex;
}

export interface AccountBinding {
  owner: Address;
  /** Same as owner for Level 3 (EOA retains assets). */
  executionAccount: Address;
  chainId: number;
  support: Level3WalletSupport;
  /** Delegated implementation when support is supported; null otherwise. */
  delegateImplementation: Address | null;
  entryPoint: Address | null;
  /** Human-readable reason when unsupported / unknown. */
  reason: string | null;
  /** True when an EIP-7702 authorization may still be required before the batch. */
  needsDelegationSetup: boolean;
}

export interface PreparedOperation {
  chainId: number;
  owner: Address;
  executionAccount: Address;
  calls: readonly CanonicalCall[];
  entryPoint: Address;
  expectedPaymaster: Address;
  delegateImplementation: Address;
  expiresAt: number;
}

export interface WalletAuthorizationRequest {
  kind: "eip7702" | "userOperation" | "typedData" | "unsupported";
  /** Opaque payload the wallet client must present; never invent signatures server-side. */
  payload: Record<string, unknown>;
  message: string;
}

export interface WalletAuthorization {
  kind: WalletAuthorizationRequest["kind"];
  raw: Hex | string;
}

export interface Level3AccountAdapter {
  inspectAccount(owner: Address, chainId: number): Promise<AccountBinding>;
  encodeCalls(calls: readonly CanonicalCall[]): Hex;
  prepareAuthorization(operation: PreparedOperation): Promise<WalletAuthorizationRequest>;
  verifyAuthorization(operation: PreparedOperation, authorization: WalletAuthorization): Promise<void>;
}

export class Level3UnsupportedError extends Error {
  readonly code = "LEVEL3_WALLET_UNSUPPORTED";
  constructor(message: string) {
    super(message);
    this.name = "Level3UnsupportedError";
  }
}

/**
 * Chain-scoped allowlist of EIP-7702 delegate implementations that passed the full Phase 0
 * evidence checklist in `docs/LEVEL3_V6_2.md`. Remains empty until that evidence exists.
 * Never add an address solely because MetaMask accepted a 7702 authorization.
 */
export const LEVEL3_APPROVED_DELEGATE_IMPLEMENTATIONS: ReadonlySet<string> = new Set();

export const LEVEL3_ENTRY_POINT_V07 = "0x0000000071727De22E5E9d8BAf0edAc6f37da032" as Address;

export interface Level3AccountReads {
  getCode(address: Address): Promise<Hex | undefined>;
  /** Optional: parse EIP-7702 designator target from code when present. */
  readDelegationTarget?(owner: Address): Promise<Address | null>;
}

function unsupportedBinding(
  owner: Address,
  chainId: number,
  reason: string,
  needsDelegationSetup = false,
): AccountBinding {
  const o = getAddress(owner);
  return {
    owner: o,
    executionAccount: o,
    chainId,
    support: "unsupported",
    delegateImplementation: null,
    entryPoint: null,
    reason,
    needsDelegationSetup,
  };
}

/**
 * Probe whether `owner` can run the Level 3 path on `chainId`.
 * Until an implementation is allowlisted and proven, always returns unsupported.
 */
export async function inspectLevel3Account(
  owner: Address,
  chainId: number,
  reads: Level3AccountReads,
): Promise<AccountBinding> {
  const o = getAddress(owner);
  if (LEVEL3_APPROVED_DELEGATE_IMPLEMENTATIONS.size === 0) {
    return unsupportedBinding(
      o,
      chainId,
      "No MetaMask EIP-7702 delegate implementation is allowlisted yet; Level 3 remains unsupported until Phase 0 real-wallet proof",
      true,
    );
  }

  const delegated =
    reads.readDelegationTarget !== undefined ? await reads.readDelegationTarget(o) : null;
  if (delegated === null) {
    const code = await reads.getCode(o);
    if (!code || code === "0x") {
      return unsupportedBinding(
        o,
        chainId,
        "EOA has no EIP-7702 delegation; wallet must complete an official authorization first",
        true,
      );
    }
    return unsupportedBinding(
      o,
      chainId,
      "Account has code but no parseable EIP-7702 delegation target for Level 3",
      false,
    );
  }

  const impl = getAddress(delegated);
  if (!LEVEL3_APPROVED_DELEGATE_IMPLEMENTATIONS.has(impl.toLowerCase())) {
    return unsupportedBinding(
      o,
      chainId,
      `Delegation target ${impl} is not an allowlisted Level 3 MetaMask path`,
      false,
    );
  }

  return {
    owner: o,
    executionAccount: o,
    chainId,
    support: "supported",
    delegateImplementation: impl,
    entryPoint: LEVEL3_ENTRY_POINT_V07,
    reason: null,
    needsDelegationSetup: false,
  };
}

/** Default adapter: capability probe only; encode/auth throw until allowlisted. */
export function createLevel3AccountAdapter(reads: Level3AccountReads): Level3AccountAdapter {
  return {
    async inspectAccount(owner, chainId) {
      return inspectLevel3Account(owner, chainId, reads);
    },
    encodeCalls() {
      throw new Level3UnsupportedError(
        "Level 3 call encoding requires an allowlisted MetaMask delegate adapter; none is active",
      );
    },
    async prepareAuthorization() {
      return {
        kind: "unsupported",
        payload: {},
        message:
          "Level 3 wallet authorization is unavailable until Phase 0 MetaMask compatibility is proven",
      };
    },
    async verifyAuthorization() {
      throw new Level3UnsupportedError("Cannot verify Level 3 wallet authorization: path unsupported");
    },
  };
}

/** Enforces Level 3 invariant: assets stay on the user EOA. */
export function assertOwnerIsExecutionAccount(owner: Address, executionAccount: Address): void {
  if (getAddress(owner) !== getAddress(executionAccount)) {
    throw new Level3UnsupportedError(
      "Level 3 requires owner == executionAccount (EOA retains assets); Controlled4337 CREATE2 accounts are Level 2 only",
    );
  }
}
