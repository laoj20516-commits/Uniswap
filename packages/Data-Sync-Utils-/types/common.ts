// Shared production types used across scripts

/** Ethereum address as a hex string. */
export type Address = string;

/** JSON-serializable values for logs, results, and configs. */
export type JsonPrimitive = string | number | boolean | null;
export type JsonValue = JsonPrimitive | JsonValue[] | { [key: string]: JsonValue };

/** Safe catch/error payload without using `any`. */
export type UnknownError = unknown;

export interface NetworkConfig {
  name: string;
  chainId: number;
  rpcUrl: string;
  blockExplorer?: string;
  isTestnet: boolean;
}

export interface DeploymentResult {
  address: string;
  txHash: string;
  deployer: string;
  block: number;
  timestamp: number;
}

export interface ContractDeployment extends DeploymentResult {
  contractName: string;
  constructorArgs?: unknown[];
}

export interface TokenConfig {
  address: string;
  name: string;
  symbol: string;
  decimals: number;
}

export interface AuthSignature {
  v: number;
  r: string;
  s: string;
  deadline: number;
}

export interface PermitData {
  token: string;
  amount: bigint;
  nonce: bigint;
  deadline: number;
  signature?: string;
}

export interface ErrorResult {
  success: false;
  error: string;
  details?: JsonValue;
}

export interface SuccessResult<T = JsonValue> {
  success: true;
  data: T;
}

export type OperationResult<T = JsonValue> = SuccessResult<T> | ErrorResult;

/** Values accepted by util.format / structured loggers. */
export type LogArg =
  | string
  | number
  | boolean
  | bigint
  | null
  | undefined
  | Error
  | JsonValue
  | Record<string, unknown>;
