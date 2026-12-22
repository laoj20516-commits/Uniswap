import { MappingProvider } from './MappingProvider.js'
import { getNetworkConfig } from '../arbitrum/instantiate_bridge.js'
import { getL2TokenAddressesFromL1 } from '../arbitrum/gateway.js'
import { TokenList } from '@laotl5342/token-lists'
import { GenericMappedTokenData } from '../constants/types.js'
import { ChainId } from '../constants/chainId.js'
import { isEvmAddress } from '../utils.js'
import arbitrumMappingsJson from '../local_mappings/arbitrum.mappings.js'

type ArbitrumLocalEntry = { childToken: string; decimals?: number }

const ARBITRUM_LOCAL_MAPPINGS = arbitrumMappingsJson as Record<string, ArbitrumLocalEntry>

/**
 * L1→L2(Arbitrum) mappings: prefer local_mappings/arbitrum.json, fallback to on-chain (Gateway) for missing entries.
 * Reduces RPC usage and speeds up builds when most tokens are already in the local file.
 */
export class ArbitrumMappingProvider implements MappingProvider {
  l1TokenList: TokenList

  constructor(l1TokenList: TokenList) {
    this.l1TokenList = l1TokenList
  }

  async provide(): Promise<GenericMappedTokenData> {
    const tokens: { [key: string]: string | undefined } = {}

    // Only L1 (mainnet) tokens with valid EVM addresses; skip Solana/other chain formats
    const tokenAddresses = this.l1TokenList.tokens
      .filter(
        (token) =>
          token.chainId === ChainId.MAINNET && isEvmAddress(token.address)
      )
      .map((token) => token.address.toLowerCase())

    const toFetch: string[] = []

    for (const addr of tokenAddresses) {
      const entry = ARBITRUM_LOCAL_MAPPINGS[addr]
      if (entry?.childToken) {
        tokens[addr] = entry.childToken
      } else {
        toFetch.push(addr)
      }
    }

    if (toFetch.length === 0) {
      return tokens
    }

    const { l1, l2 } = await getNetworkConfig()
    const batchSize = 100
    const batches: string[] = []
    for (let i = 0; i < toFetch.length; i += batchSize) {
      const batch = toFetch.slice(i, i + batchSize)
      const batchResults = await getL2TokenAddressesFromL1(
        batch,
        l1.multiCaller,
        l2.network.tokenBridge.l1GatewayRouter
      )
      const filteredResults = batchResults.filter(
        (addr): addr is string => addr !== undefined
      )
      batches.push(...filteredResults)
    }

    toFetch.forEach((addr, index) => {
      const l2Addr = batches[index]
      if (l2Addr) tokens[addr] = l2Addr
    })

    return tokens
  }
}
