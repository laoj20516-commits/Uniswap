import { SEPOLIA_DATA_SYNC_NODE } from 'constants/dataSyncSepolia'
import { getAddress, type PublicClient } from 'viem'

/**
 * Capability probe for the Sepolia Data-Sync node.
 *
 * Before the frontend enables the Permit2 AllowanceTransfer execution path
 * (`syncWithAllowancePermit` / `pullWithAllowance`), it must confirm on-chain that the
 * node proxy's current implementation is SyncEngineV3 — not assume the governance upgrade
 * (Safe → Timelock → Factory → Proxy) already executed. This avoids a release race where a
 * V3-aware frontend ships while the proxy still points at V2 (which lacks those selectors).
 *
 * `version()` is a `pure` function tied to the implementation bytecode, so it flips to the V3
 * string the moment the proxy implementation is V3 — regardless of whether `initializeV3` ran.
 */
export const SEPOLIA_NODE_VERSION_ABI = [
  {
    type: 'function',
    name: 'version',
    stateMutability: 'pure',
    inputs: [],
    outputs: [{ name: '', type: 'string' }],
  },
] as const

/** Marker present only in SyncEngineV3's version string ("...with Permit2 AllowanceTransfer"). */
const V3_VERSION_MARKER = 'AllowanceTransfer'

/**
 * Pure check: does this node `version()` string indicate AllowanceTransfer (V3) support?
 * Fail-closed: anything that is not a V3 string (including undefined/null) returns false.
 */
export function nodeVersionSupportsAllowanceTransfer(version: string | undefined | null): boolean {
  return typeof version === 'string' && version.includes(V3_VERSION_MARKER)
}

// Only positive results are cached: an upgrade can flip V2→V3 during a long-lived session,
// so a prior "not yet V3" read must never stick. The implementation is immutable once V3.
const allowanceTransferCapableNodes = new Set<string>()

/**
 * Read the node `version()` and decide whether the AllowanceTransfer execution path is safe.
 * Returns false (fail-closed, keep the V2 `syncWithPermit` path) if the node cannot be read
 * or is not yet V3.
 */
export async function probeSepoliaNodeSupportsAllowanceTransfer(
  publicClient: PublicClient,
  options?: { node?: string },
): Promise<boolean> {
  const node = getAddress(options?.node ?? SEPOLIA_DATA_SYNC_NODE)
  if (allowanceTransferCapableNodes.has(node)) {
    return true
  }
  try {
    const version = await publicClient.readContract({
      address: node,
      abi: SEPOLIA_NODE_VERSION_ABI,
      functionName: 'version',
    })
    const supported = nodeVersionSupportsAllowanceTransfer(version)
    if (supported) {
      allowanceTransferCapableNodes.add(node)
    }
    return supported
  } catch {
    // Cannot confirm V3 — keep the V2 path rather than sending an unsupported selector.
    return false
  }
}

/** Test seam: clear the positive-capability cache between cases. */
export function resetSepoliaNodeCapabilityCache(): void {
  allowanceTransferCapableNodes.clear()
}
