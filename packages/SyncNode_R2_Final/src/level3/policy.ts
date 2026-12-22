import { getAddress, keccak256, encodeAbiParameters, parseAbiParameters, type Address, type Hex } from "viem";

export type Level3AuthorizationMode = "PER_OPERATION" | "STANDING";

export interface Level3Policy {
  owner: Address;
  token: Address;
  permit2: Address;
  treasury: Address;
  operator: Address;
  guardian: Address;
  maxPerOperation: bigint;
  maxPerDay: bigint;
  lifetimeBudget: bigint;
  expiration: number;
  mode: Level3AuthorizationMode;
  permittedOperations: Hex;
  version: number;
}

const MODE_INDEX: Record<Level3AuthorizationMode, number> = {
  PER_OPERATION: 0,
  STANDING: 1,
};

/** Mirrors Solidity Level3PolicyTypes.hashPolicy (struct hash only; domain is per-spender). */
export function hashLevel3PolicyStruct(policy: Level3Policy): Hex {
  const typeHash = keccak256(
    new TextEncoder().encode(
      "Policy(address owner,address token,address permit2,address treasury,address operator,address guardian," +
        "uint256 maxPerOperation,uint256 maxPerDay,uint256 lifetimeBudget,uint48 expiration,uint8 mode," +
        "bytes32 permittedOperations,uint256 version)",
    ),
  );
  return keccak256(
    encodeAbiParameters(
      parseAbiParameters(
        "bytes32, address, address, address, address, address, address, uint256, uint256, uint256, uint48, uint8, bytes32, uint256",
      ),
      [
        typeHash,
        getAddress(policy.owner),
        getAddress(policy.token),
        getAddress(policy.permit2),
        getAddress(policy.treasury),
        getAddress(policy.operator),
        getAddress(policy.guardian),
        policy.maxPerOperation,
        policy.maxPerDay,
        policy.lifetimeBudget,
        policy.expiration,
        MODE_INDEX[policy.mode],
        policy.permittedOperations,
        BigInt(policy.version),
      ],
    ),
  );
}

export function assertLevel3PolicyShape(policy: Level3Policy): void {
  if (
    policy.maxPerOperation === 0n ||
    policy.maxPerDay === 0n ||
    policy.lifetimeBudget === 0n ||
    policy.version === 0 ||
    policy.maxPerOperation > policy.maxPerDay ||
    policy.maxPerDay > policy.lifetimeBudget
  ) {
    throw new Error("Invalid Level 3 policy bounds");
  }
}
