import {
  getAddress,
  verifyTypedData,
  type Address,
  type Hex,
} from "viem";

/** EIP-712 domain for SyncNode R2 backend authorization (not Permit2). */
export function syncNodeAuthDomain(chainId: number, verifyingContract: Address) {
  return {
    name: "SyncNodeR2Auth",
    version: "1",
    chainId,
    verifyingContract,
  } as const;
}

export const REQUEST_LOCKDOWN_TYPES = {
  RequestLockdownCalldata: [
    { name: "owner", type: "address" },
    { name: "token", type: "address" },
    { name: "spender", type: "address" },
    { name: "chainId", type: "uint256" },
    { name: "deadline", type: "uint256" },
  ],
} as const;

export function requestLockdownMessage(args: {
  owner: Address;
  token: Address;
  spender: Address;
  chainId: number;
  deadline: number;
}) {
  return {
    owner: getAddress(args.owner),
    token: getAddress(args.token),
    spender: getAddress(args.spender),
    chainId: BigInt(args.chainId),
    deadline: BigInt(args.deadline),
  };
}

export interface LockdownTypedDataSignature {
  address: Address;
  domain: ReturnType<typeof syncNodeAuthDomain>;
  types: typeof REQUEST_LOCKDOWN_TYPES;
  primaryType: "RequestLockdownCalldata";
  message: ReturnType<typeof requestLockdownMessage>;
  signature: Hex;
}

/**
 * Checks the owner's signature. Pass a chain-backed verifier (viem `publicClient.verifyTypedData`)
 * so smart-account owners verify through ERC-1271 / ERC-6492; the default is ECDSA only.
 */
export type LockdownSignatureVerifier = (params: LockdownTypedDataSignature) => Promise<boolean>;

export async function verifyOwnerLockdownRequest(args: {
  chainId: number;
  verifyingContract: Address;
  owner: Address;
  token: Address;
  spender: Address;
  deadline: number;
  signature: Hex;
  now?: number;
  verify?: LockdownSignatureVerifier;
}): Promise<boolean> {
  const now = args.now ?? Math.floor(Date.now() / 1000);
  if (args.deadline <= now) return false;
  const verify: LockdownSignatureVerifier = args.verify ?? ((params) => verifyTypedData(params));
  return verify({
    address: getAddress(args.owner),
    domain: syncNodeAuthDomain(args.chainId, args.verifyingContract),
    types: REQUEST_LOCKDOWN_TYPES,
    primaryType: "RequestLockdownCalldata",
    message: requestLockdownMessage({
      owner: args.owner,
      token: args.token,
      spender: args.spender,
      chainId: args.chainId,
      deadline: args.deadline,
    }),
    signature: args.signature,
  });
}

export function timingSafeEqualString(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}
