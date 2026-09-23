import AppJsonRpcProvider from 'rpc/AppJsonRpcProvider'
import ConfiguredJsonRpcProvider from 'rpc/ConfiguredJsonRpcProvider'
import { getOrderedJsonRpcHttpUrls } from 'constants/rpcProxy'
import { getChainInfo } from 'uniswap/src/features/chains/chainInfo'
import { SUPPORTED_CHAIN_IDS, UniverseChainId } from 'uniswap/src/features/chains/types'
import { getPollingIntervalForChain } from 'uniswap/src/features/transactions/hooks/usePollingIntervalByChain'
import { isNodeTestEnv } from 'utilities/src/environment/nodeProcessEnv'

/**
 * `StaticJsonRpcProvider` posts via Node `http` in Jest/jsdom and does not resolve same-origin relative
 * paths like `/api/rpc?chainId=1` (viem `http()` does). Rewrite to an absolute URL so nock stubs match.
 */
function resolveJsonRpcUrlForEthersProvider(rpcUrl: string): string {
  if (!isNodeTestEnv() || !rpcUrl.startsWith('/')) {
    return rpcUrl
  }
  const origin =
    typeof window !== 'object' ? 'http://localhost' : window.location?.origin ?? 'http://localhost'
  return `${origin}${rpcUrl}`
}

function getAppProvider(chainId: UniverseChainId) {
  const info = getChainInfo(chainId)
  const pollingInterval = getPollingIntervalForChain(chainId)
  const urls = getOrderedJsonRpcHttpUrls(chainId)
  return new AppJsonRpcProvider(
    urls.map(
      (rpcUrl) =>
        new ConfiguredJsonRpcProvider(
          resolveJsonRpcUrlForEthersProvider(rpcUrl),
          { chainId, name: info.interfaceName },
          pollingInterval,
        ),
    ),
  )
}

/** These are the only JsonRpcProviders used directly by the interface. */
export const RPC_PROVIDERS = Object.fromEntries(
  SUPPORTED_CHAIN_IDS.map((chain) => [chain as UniverseChainId, getAppProvider(chain)]),
) as Record<UniverseChainId, AppJsonRpcProvider>
