import {
  BaseError,
  ContractFunctionRevertedError,
  concat,
  getAddress,
  keccak256,
  parseSignature,
  type Address,
  type Hex,
  type PublicClient,
} from "viem";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { erc2612Abi, erc2612PermitTypedData, readErc2612Context, type Erc2612Domain } from "./erc2612.js";

/**
 * - COMPATIBLE: the token accepted a permit signed by a fresh EOA at its real nonce and refused
 *   the same permit signed by another key. Proves the format under this test condition only,
 *   not for every owner (e.g. owners with code may be verified differently by the token).
 * - INCOMPATIBLE: the token reverted the valid permit, or accepted a stranger's signature.
 * - UNAVAILABLE: no answer (RPC failure, no EIP-2612 surface read): never cached.
 */
export type Erc2612ProbeResult =
  | { kind: "COMPATIBLE"; domain: Erc2612Domain }
  | { kind: "INCOMPATIBLE"; reason: string }
  | { kind: "UNAVAILABLE"; reason: string };

/** Signing window of the probe's permit, measured from the latest block. */
const PROBE_DEADLINE_SECONDS = 600n;

/** Upper bound on reusing a verdict when an upgrade is not visible in the fingerprinted slots. */
export const ERC2612_PROBE_TTL_MS = 60 * 60 * 1000;

/** Any positive amount: tokens may treat a zero-value permit differently. */
export const ERC2612_PROBE_VALUE = 1n;

/** EIP-1967 implementation and beacon slots, and the pre-1967 slot of OpenZeppelin (zos) proxies such as USDC. */
const IMPLEMENTATION_SLOTS: readonly Hex[] = [
  "0x360894a13ba1a3210667c828492db98dca3e2076cc3735a920a3ca505d382bbc",
  "0xa3f0ad74e5423aebfd80d3ef4346578335a9a72aeaee59ff6cb3582b35133d50",
  "0x7050c9e0f4ca769c69bd3a8ef740bc37934f8e2c036e5a723fd8ee048ed3f8c3",
];

function isRevert(error: unknown): boolean {
  return error instanceof BaseError && error.walk((e) => e instanceof ContractFunctionRevertedError) !== null;
}

function describe(error: unknown): string {
  return error instanceof BaseError ? error.shortMessage : error instanceof Error ? error.message : String(error);
}

async function simulatePermit(
  client: PublicClient,
  token: Address,
  args: { owner: Address; spender: Address; value: bigint; deadline: bigint; signature: Hex },
): Promise<"ACCEPTED" | "REVERTED"> {
  const { r, s, v, yParity } = parseSignature(args.signature);
  try {
    await client.simulateContract({
      account: args.owner,
      address: token,
      abi: erc2612Abi,
      functionName: "permit",
      args: [args.owner, args.spender, args.value, args.deadline, Number(v ?? BigInt(yParity + 27)), r, s],
    });
    return "ACCEPTED";
  } catch (error) {
    if (isRevert(error)) return "REVERTED";
    throw error;
  }
}

/** Simulates `token.permit` for a throwaway EOA; nothing is broadcast and no key is persisted. */
export async function probeErc2612Permit(args: {
  client: PublicClient;
  token: Address;
  spender: Address;
  value: bigint;
}): Promise<Erc2612ProbeResult> {
  if (args.value <= 0n) throw new RangeError("probe value must be positive");
  const token = getAddress(args.token);
  const spender = getAddress(args.spender);
  const signer = privateKeyToAccount(generatePrivateKey());
  const stranger = privateKeyToAccount(generatePrivateKey());
  try {
    const [block, read] = await Promise.all([
      args.client.getBlock({ blockTag: "latest" }),
      readErc2612Context({ client: args.client, token, owner: signer.address, deadline: 0n }),
    ]);
    if (read === null) return { kind: "UNAVAILABLE", reason: "no EIP-2612 domain or nonce could be read" };
    const deadline = block.timestamp + PROBE_DEADLINE_SECONDS;
    const context = { ...read, deadline };

    const typedData = erc2612PermitTypedData(context, spender, args.value);
    const call = { owner: signer.address, spender, value: args.value, deadline };
    const [validSignature, forgedSignature] = await Promise.all([
      signer.signTypedData(typedData),
      stranger.signTypedData(typedData),
    ]);
    // Both simulations run concurrently; the valid permit's verdict still takes precedence.
    const [valid, forged] = await Promise.allSettled([
      simulatePermit(args.client, token, { ...call, signature: validSignature }),
      simulatePermit(args.client, token, { ...call, signature: forgedSignature }),
    ]);
    if (valid.status === "rejected") throw valid.reason;
    if (valid.value === "REVERTED") return { kind: "INCOMPATIBLE", reason: "the token reverted a valid permit" };
    if (forged.status === "rejected") throw forged.reason;
    if (forged.value === "ACCEPTED") return { kind: "INCOMPATIBLE", reason: "the token accepted a stranger's signature" };
    return { kind: "COMPATIBLE", domain: context.domain };
  } catch (error) {
    return { kind: "UNAVAILABLE", reason: describe(error) };
  }
}

/** Changes when the token's code or a known proxy implementation slot changes. */
export async function readTokenFingerprint(client: PublicClient, token: Address): Promise<Hex> {
  const address = getAddress(token);
  const [code, ...slots] = await Promise.all([
    client.getCode({ address }),
    ...IMPLEMENTATION_SLOTS.map((slot) => client.getStorageAt({ address, slot })),
  ]);
  return keccak256(concat([keccak256(code ?? "0x"), ...slots.map((slot) => slot ?? "0x")]));
}

export interface Erc2612ProbeCache {
  check(token: Address): Promise<Erc2612ProbeResult>;
}

/**
 * One probe per (chainId, token) until the TTL lapses or the fingerprint changes (proxy upgrade).
 * UNAVAILABLE results and fingerprint read failures are never cached.
 */
export function createErc2612ProbeCache(deps: {
  chainId: number;
  ttlMs: number;
  nowMs: () => number;
  fingerprint: (token: Address) => Promise<Hex>;
  probe: (token: Address) => Promise<Erc2612ProbeResult>;
}): Erc2612ProbeCache {
  const entries = new Map<string, { fingerprint: Hex; result: Erc2612ProbeResult; expiresAt: number }>();
  return {
    async check(token) {
      const key = `${deps.chainId}:${getAddress(token)}`;
      let fingerprint: Hex;
      try {
        fingerprint = await deps.fingerprint(token);
      } catch (error) {
        return { kind: "UNAVAILABLE", reason: describe(error) };
      }
      const hit = entries.get(key);
      if (hit && hit.fingerprint === fingerprint && hit.expiresAt > deps.nowMs()) return hit.result;
      const result = await deps.probe(token);
      if (result.kind === "UNAVAILABLE") entries.delete(key);
      else entries.set(key, { fingerprint, result, expiresAt: deps.nowMs() + deps.ttlMs });
      return result;
    },
  };
}
