import { keccak256, toHex } from "viem";
import type { ExecutionRequest, ExecutionScope, ExecutionState, OnChainPullCapacity } from "../src/types.js";

export const OWNER = "0xEadac9747f55E73D195dAa2B76204b2967E7fe34" as const;
export const SPENDER = "0x2f2a702c6CfFFB20262CE82f6cBB6deEE95cFA38" as const;
export const TOKEN = "0x1c7D4B196Cb0C7B01d743Fbc6116a902379C7238" as const;
export const OTHER_TOKEN = "0x7b79995e5f793A07Bc00c21412e50Ecae098E7f9" as const;
export const TREASURY = "0x428Fe41249298851dA9af51F9A54DD863Fd4731b" as const;
export const CHAIN_ID = 11155111;

export const scope: ExecutionScope = { allowedTokens: [TOKEN] };

export function operationId(label: string) {
  return keccak256(toHex(label));
}

export function request(label: string, amount: bigint, overrides: Partial<ExecutionRequest> = {}): ExecutionRequest {
  return { operationId: operationId(label), owner: OWNER, token: TOKEN, amount, ...overrides };
}

export const emptyState: ExecutionState = { inFlight: 0n, operationStatus: null };

export function capacity(pullableNow: bigint, tokenDisabled = false): OnChainPullCapacity {
  return { pullableNow, tokenDisabled };
}
