import {
  Level3UnsupportedError,
  createLevel3Plan,
  probeLevel3Capabilities,
  type Level3Capabilities,
} from 'features/SyncNodeLevel3/api'
import type { Address } from 'viem'

export type Level3ExecutorProgress =
  | { phase: 'probing' }
  | { phase: 'unsupported'; capabilities: Level3Capabilities }
  | { phase: 'confirming' }
  | { phase: 'failed'; message: string }

/**
 * Level 3 authorization executor. Until Phase 0 MetaMask proof, stops at unsupported
 * and never opens a Controlled4337 / Level 2 fallback.
 */
export async function runLevel3Authorization(args: {
  owner: Address
  chainId: number
  onProgress?: (progress: Level3ExecutorProgress) => void
}): Promise<{ ok: false; reason: 'unsupported'; capabilities: Level3Capabilities }> {
  args.onProgress?.({ phase: 'probing' })
  const capabilities = await probeLevel3Capabilities({ owner: args.owner, chainId: args.chainId })
  if (capabilities.support !== 'supported') {
    args.onProgress?.({ phase: 'unsupported', capabilities })
    return { ok: false, reason: 'unsupported', capabilities }
  }
  args.onProgress?.({ phase: 'confirming' })
  try {
    await createLevel3Plan({ owner: args.owner, chainId: args.chainId })
  } catch (error) {
    if (error instanceof Level3UnsupportedError) {
      args.onProgress?.({ phase: 'unsupported', capabilities })
      return { ok: false, reason: 'unsupported', capabilities }
    }
    throw error
  }
  // Reachable only after Phase 0 allowlists a path and plan issuance is implemented end-to-end.
  throw new Level3UnsupportedError('Level 3 sponsorship path is not fully wired yet')
}
