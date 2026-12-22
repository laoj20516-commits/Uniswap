import {
  domainSeparator,
  getAddress,
  isAddressEqual,
  keccak256,
  parseAbi,
  toHex,
  verifyTypedData,
  type Address,
  type Hex,
  type PublicClient,
} from "viem";
import { delegateFromCode } from "../gas/eip7702.js";

export const ERC2612_PERMIT_TYPES = {
  Permit: [
    { name: "owner", type: "address" },
    { name: "spender", type: "address" },
    { name: "value", type: "uint256" },
    { name: "nonce", type: "uint256" },
    { name: "deadline", type: "uint256" },
  ],
} as const;

export const ERC2612_PERMIT_TYPEHASH = keccak256(
  toHex("Permit(address owner,address spender,uint256 value,uint256 nonce,uint256 deadline)"),
);

/** Signature window offered in approval plans. */
export const ERC2612_DEADLINE_SECONDS = 30n * 60n;

export const erc2612Abi = parseAbi([
  "function permit(address owner,address spender,uint256 value,uint256 deadline,uint8 v,bytes32 r,bytes32 s)",
  "function nonces(address owner) view returns (uint256)",
  "function DOMAIN_SEPARATOR() view returns (bytes32)",
  "function PERMIT_TYPEHASH() view returns (bytes32)",
  "function name() view returns (string)",
  "function version() view returns (string)",
  "function eip712Domain() view returns (bytes1 fields,string name,string version,uint256 chainId,address verifyingContract,bytes32 salt,uint256[] extensions)",
]);

export interface Erc2612Domain {
  name: string;
  version: string;
  chainId: number;
  verifyingContract: Address;
}

/** Everything needed to ask `owner` for an EIP-2612 permit on one token. */
export interface Erc2612Context {
  owner: Address;
  domain: Erc2612Domain;
  nonce: bigint;
  deadline: bigint;
}

/**
 * Picks the (name, version) whose EIP-712 domain hashes to the token's `DOMAIN_SEPARATOR()`.
 * Returns null when none match (salted or non-standard domains), so the backend never asks
 * the owner for a signature the token would reject.
 */
export function resolveErc2612Domain(args: {
  domainSeparator: Hex;
  chainId: number;
  token: Address;
  candidates: ReadonlyArray<{ name: string; version: string }>;
}): Erc2612Domain | null {
  const verifyingContract = getAddress(args.token);
  for (const { name, version } of args.candidates) {
    const domain = { name, version, chainId: args.chainId, verifyingContract };
    if (domainSeparator({ domain }).toLowerCase() === args.domainSeparator.toLowerCase()) return domain;
  }
  return null;
}

async function tryRead<T>(read: () => Promise<T>): Promise<T | undefined> {
  try {
    return await read();
  } catch {
    return undefined;
  }
}

/**
 * Whether the owner's own ECDSA permit signature is accepted whatever path the token verifies it
 * on: a code-less EOA, or an EOA whose EIP-7702 delegate is in `allowed7702Delegates`.
 *
 * Tokens such as USDC v2.2 verify through ERC-1271 whenever the owner has code, so a delegate
 * may only be allowlisted when its `isValidSignature(hash, sig)` accepts exactly
 * `ecrecover(hash, sig) == address(this)` (e.g. the MetaMask EIP7702StatelessDeleGator).
 */
function ownerSignsPermit(code: Hex | undefined, allowed7702Delegates: readonly Address[]): boolean {
  if (code === undefined || code === "0x") return true;
  const delegate = delegateFromCode(code);
  return delegate !== null && allowed7702Delegates.some((allowed) => isAddressEqual(allowed, delegate));
}

/**
 * Returns the permit context when `token` implements EIP-2612 and `owner` signs permits with its
 * own key (see `ownerSignsPermit`), otherwise null.
 */
export async function readErc2612Context(args: {
  client: PublicClient;
  token: Address;
  owner: Address;
  deadline: bigint;
  allowed7702Delegates?: readonly Address[];
}): Promise<Erc2612Context | null> {
  const token = getAddress(args.token);
  const owner = getAddress(args.owner);
  const read = { address: token, abi: erc2612Abi } as const;

  // One concurrent round: with a multicall-batching client the token reads share a single eth_call.
  const [code, separator, nonce, typehash, eip5267, name, version, chainId] = await Promise.all([
    args.client.getCode({ address: owner }),
    tryRead(() => args.client.readContract({ ...read, functionName: "DOMAIN_SEPARATOR" })),
    tryRead(() => args.client.readContract({ ...read, functionName: "nonces", args: [owner] })),
    tryRead(() => args.client.readContract({ ...read, functionName: "PERMIT_TYPEHASH" })),
    tryRead(() => args.client.readContract({ ...read, functionName: "eip712Domain" })),
    tryRead(() => args.client.readContract({ ...read, functionName: "name" })),
    tryRead(() => args.client.readContract({ ...read, functionName: "version" })),
    args.client.chain?.id ?? args.client.getChainId(),
  ]);
  if (!ownerSignsPermit(code, args.allowed7702Delegates ?? [])) return null;
  if (separator === undefined || nonce === undefined) return null;
  if (typehash !== undefined && typehash.toLowerCase() !== ERC2612_PERMIT_TYPEHASH.toLowerCase()) return null;

  const candidates: { name: string; version: string }[] = [];
  if (eip5267) candidates.push({ name: eip5267[1], version: eip5267[2] });
  if (name !== undefined) {
    if (version !== undefined) candidates.push({ name, version });
    candidates.push({ name, version: "1" });
  }

  const domain = resolveErc2612Domain({ domainSeparator: separator, chainId, token, candidates });
  return domain === null ? null : { owner, domain, nonce, deadline: args.deadline };
}

export function erc2612PermitTypedData(context: Erc2612Context, spender: Address, value: bigint) {
  return {
    domain: context.domain,
    types: ERC2612_PERMIT_TYPES,
    primaryType: "Permit" as const,
    message: {
      owner: getAddress(context.owner),
      spender: getAddress(spender),
      value,
      nonce: context.nonce,
      deadline: context.deadline,
    },
  };
}

export type Erc2612PermitTypedData = ReturnType<typeof erc2612PermitTypedData>;

/** ECDSA check of the owner's key; the token's own check (ecrecover or ERC-1271) is simulated before broadcast. */
export function verifyErc2612PermitSignature(
  context: Erc2612Context,
  spender: Address,
  value: bigint,
  signature: Hex,
): Promise<boolean> {
  return verifyTypedData({
    address: context.owner,
    ...erc2612PermitTypedData(context, spender, value),
    signature,
  });
}
