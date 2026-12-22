import 'uniswap/src/features/ens/viemEnsCcipWarmup'

import type { Hex } from 'viem'
import { normalize } from 'viem/ens'
import { UniverseChainId } from 'uniswap/src/features/chains/types'
import { createMainnetEnsPublicClient } from 'uniswap/src/features/ens/createEnsPublicClient'
import { universeChainIdToEnsAddrCoinType } from 'uniswap/src/features/ens/ensCoinType'
import { ensResolved501BytesHexToSolanaBase58 } from 'uniswap/src/features/ens/ensSlip44Solana'
import { getEnsAddrDecodedHex } from 'uniswap/src/features/ens/ensUniversalResolverAddr'

/**
 * Forward-resolve an ENS name on Ethereum L1 (Universal Resolver) to an address for the target chain
 * (default ETH, ENSIP-11 EVM coin types, SLIP-44 501 + Base58 for Solana).
 */
export async function resolveEnsNameToChainAddress(
  name: string,
  resolutionChainId: UniverseChainId,
  signal?: AbortSignal,
): Promise<string | null> {
  if (signal?.aborted) {
    return null
  }

  const coin = universeChainIdToEnsAddrCoinType(resolutionChainId)
  const client = createMainnetEnsPublicClient(signal ? { signal } : undefined)
  if (!client) {
    return null
  }
  try {
    const ensName = normalize(name)
    const raw: Hex | null =
      typeof coin === 'number'
        ? await getEnsAddrDecodedHex(client, { name: ensName, coinType: coin })
        : await getEnsAddrDecodedHex(client, { name: ensName })
    if (!raw) {
      return null
    }
    if (resolutionChainId === UniverseChainId.Solana) {
      return ensResolved501BytesHexToSolanaBase58(raw)
    }
    return raw
  } catch {
    return null
  }
}
