/* eslint-disable no-console -- debug script */
import { Protocol } from '@laotl5342/router-sdk'
import { CurrencyAmount, TradeType } from '@laotl5342/sdk-core'
import { AlphaRouter, INTENT } from '@uniswap/smart-order-router'
import { DEFAULT_ROUTING_CONFIG_BY_CHAIN } from '@uniswap/smart-order-router/build/main/routers/alpha-router/config.js'
import { loadRepoEnvDefaultsOnce } from '../src/config/loadRepoEnvDefaults.js'
import { getChainFromChainId } from '../src/constants/chainAddresses.js'
import { getBackendRouteCachingProvider } from '../src/services/quoteAlphaRouter/backendRouteCache.js'
import { teardownAlphaRouter } from '../src/services/quoteAlphaRouter/generateQuoteAlphaRouter.js'
import { resolveCurrencyForAlphaRouter } from '../src/services/quoteAlphaRouter/resolveCurrencyForAlphaRouter.js'
import { sorSwapRouteToUraRoute } from '../src/services/quoteAlphaRouter/sorSwapRouteToUraRoute.js'
import {
  ensureNativeV4ClassicIntegrationTestEnv,
  pinLiveMainnetRpcForNativeV4Integration,
} from '../src/test/helpers/nativeV4ClassicIntegrationGate.js'
import { getRpcProviderByChainId } from '../src/utils/rpc.js'

loadRepoEnvDefaultsOnce()
ensureNativeV4ClassicIntegrationTestEnv()
await pinLiveMainnetRpcForNativeV4Integration(8_000)
await teardownAlphaRouter()

const provider = getRpcProviderByChainId(1)
if (!provider) {
  console.error('SOR_ERROR no RPC provider')
  process.exit(1)
}

const chain = getChainFromChainId(1)
if (!chain) {
  process.exit(1)
}
const currencyIn = await resolveCurrencyForAlphaRouter(chain, 'ETH')
const currencyOut = await resolveCurrencyForAlphaRouter(
  chain,
  '0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48',
)
if (!currencyIn || !currencyOut) {
  console.error('SOR_ERROR currency resolve failed')
  process.exit(1)
}
const amount = CurrencyAmount.fromRawAmount(currencyIn, '10000000000000000')
const localV2 = process.env.UNISWAP_V2_POOLS_JSON_PATH?.trim() || undefined
const localV3 = process.env.UNISWAP_V3_POOLS_JSON_PATH?.trim() || undefined
const localV4 = process.env.UNISWAP_V4_POOLS_JSON_PATH?.trim() || undefined
const router = new AlphaRouter({
  chainId: 1,
  provider,
  ...(localV2 ? { localV2PoolsJsonPath: localV2 } : {}),
  ...(localV3 ? { localV3PoolsJsonPath: localV3 } : {}),
  ...(localV4 ? { localV4PoolsJsonPath: localV4 } : {}),
  ...(getBackendRouteCachingProvider()
    ? { routeCachingProvider: getBackendRouteCachingProvider() }
    : {}),
})
const timeoutMs = Number.parseInt(process.env.ALPHA_ROUTER_TIMEOUT_MS ?? '90000', 10)

try {
  const swapRoute = await Promise.race([
    router.route(amount, currencyOut, TradeType.EXACT_INPUT, undefined, {
      ...DEFAULT_ROUTING_CONFIG_BY_CHAIN(1),
      intent: INTENT.QUOTE,
      useCachedRoutes: true,
      optimisticCachedRoutes: true,
      protocols: [Protocol.V4],
    }),
    new Promise<never>((_, reject) => {
      setTimeout(() => reject(new Error(`timeout after ${timeoutMs}ms`)), timeoutMs)
    }),
  ])
  console.log('swapRoute', swapRoute ? 'ok' : 'null')
  if (swapRoute) {
    console.log('quote', swapRoute.quote.quotient.toString())
    console.log('routeLen', swapRoute.route.length)
    const mapped = sorSwapRouteToUraRoute(swapRoute, 1, 'exactIn')
    console.log('mappedLen', mapped.route.length)
  }
} catch (e) {
  console.error('SOR_ERROR', e instanceof Error ? e.message : String(e))
}

await teardownAlphaRouter()
process.exit(0)
