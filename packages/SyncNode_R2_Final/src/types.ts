export type Address = `0x${string}`;
export type Hex = `0x${string}`;

/** Every strategy is gas-free for the owner: the relayer or an ERC-4337 paymaster pays. */
export type GasStrategy = "RELAYER" | "EIP2612_PERMIT" | "ERC4337_PAYMASTER";

export type OperationStatus =
  | "RESERVED"
  | "SUBMITTED"
  | "CONFIRMED"
  | "FAILED"
  | "UNKNOWN";

export interface PermitDetails {
  token: Address;
  amount: bigint;
  expiration: bigint;
  nonce: bigint;
}

export interface PermitSingle {
  details: PermitDetails;
  spender: Address;
  sigDeadline: bigint;
}

export interface PermitBatch {
  details: PermitDetails[];
  spender: Address;
  sigDeadline: bigint;
}

/**
 * One pull the internal service asks for. `operationId` is the backend idempotency key; the
 * owner does not sign individual pulls — their Permit2 signature is a standing authorization.
 */
export interface ExecutionRequest {
  operationId: Hex;
  owner: Address;
  token: Address;
  amount: bigint;
}

/** Tokens this backend will pull. The spender's limits are raw units shared by every token. */
export interface ExecutionScope {
  allowedTokens: readonly Address[];
}

/** On-chain inputs read right before reserving. */
export interface OnChainPullCapacity {
  /** Largest single pull that passes every spender and Permit2 check (see computePullCapacity). */
  pullableNow: bigint;
  tokenDisabled: boolean;
}

export interface ExecutionState {
  /** Amount of other RESERVED / SUBMITTED / UNKNOWN pulls for the same (owner, token). */
  inFlight: bigint;
  /** Status of an existing execution row for this operation, if any. */
  operationStatus: OperationStatus | null;
}

export type ExecutionErrorCode =
  | "NOT_FOUND"
  | "DUPLICATE"
  | "REQUEST_MISMATCH"
  | "TOKEN_NOT_ALLOWED"
  | "TOKEN_DISABLED"
  | "CAPACITY_EXCEEDED"
  | "INVALID";

export interface ExecutionResult {
  success: boolean;
  status: OperationStatus | "REJECTED";
  strategy: GasStrategy;
  transactionHash?: Hex;
  error?: string;
  code?: ExecutionErrorCode;
}

export interface Eip1193Provider {
  request(args: { method: string; params?: unknown[] | object }): Promise<unknown>;
}
