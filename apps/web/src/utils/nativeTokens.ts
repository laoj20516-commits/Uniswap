import { supportedChainIdFromGQLChain } from 'graphql/data/util'
import { Chain } from 'uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks'
import { DEFAULT_NATIVE_ADDRESS, getChainInfo } from 'uniswap/src/features/chains/chainInfo'

export function getNativeTokenDBAddress(chain: Chain): string | undefined {
  const pageChainId = supportedChainIdFromGQLChain(chain)
  if (pageChainId === undefined) {
    return undefined
  }

  const chainInfo = getChainInfo(pageChainId)
  const explicit = chainInfo.backendChain.nativeTokenBackendAddress
  if (explicit) {
    return explicit
  }

  // Align with Ethereum mainnet: chains whose native currency uses the sentinel address
  // must resolve GraphQL `token(chain, address)` for `/explore/tokens/<chain>/NATIVE`.
  if (chainInfo.nativeCurrency.address === DEFAULT_NATIVE_ADDRESS) {
    return DEFAULT_NATIVE_ADDRESS
  }

  return undefined
}
