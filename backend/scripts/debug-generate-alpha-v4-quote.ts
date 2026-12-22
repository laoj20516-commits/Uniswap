/* eslint-disable no-console -- debug script */
import { Protocol } from '@laotl5342/router-sdk'
import { CurrencyAmount, TradeType } from '@laotl5342/sdk-core'
import { AlphaRouter } from '@uniswap/smart-order-router'
import { loadRepoEnvDefaultsOnce } from '../src/config/loadRepoEnvDefaults.js'
import { getChainFromChainId } from '../src/constants/chainAddresses.js'
import {
  getBackendRouteCachingProvider,
  resetBackendRouteCache,
} from '../src/services/quoteAlphaRouter/backendRouteCache.js'
import {
  generateQuoteAlphaRouter,
  teardownAlphaRouter,
} from '../src/services/quoteAlphaRouter/generateQuoteAlphaRouter.js'
import { resolveCurrencyForAlphaRouter } from '../src/services/quoteAlphaRouter/resolveCurrencyForAlphaRouter.js'
import type { ClassicQuoteData, URAQuoteResponse } from '../src/services/quoteService.types.js'
import {
  ensureNativeV4ClassicIntegrationTestEnv,
  getMainnetRpcUrlForNativeV4Tests,
  pinLiveMainnetRpcForNativeV4Integration,
} from '../src/test/helpers/nativeV4ClassicIntegrationGate.js'
import { getRpcProviderByChainId } from '../src/utils/rpc.js'

function isClassicUraResponse(
  ura: URAQuoteResponse,
): ura is URAQuoteResponse & { quote: ClassicQuoteData } {
  if (ura.routing !== 'CLASSIC' || ura.quote == null || typeof ura.quote !== 'object') {
    return false
  }
  return Array.isArray((ura.quote as ClassicQuoteData).route)
}

loadRepoEnvDefaultsOnce()
ensureNativeV4ClassicIntegrationTestEnv()
const pinned = await pinLiveMainnetRpcForNativeV4Integration(8_000)
console.log('pinned', pinned, 'rpc', getMainnetRpcUrlForNativeV4Tests())
await teardownAlphaRouter()
resetBackendRouteCache()

const chain = getChainFromChainId(1)
if (!chain) {
  console.error('missing chain 1')
  process.exit(1)
}

const currencyIn = await resolveCurrencyForAlphaRouter(chain, 'ETH')
const currencyOut = await resolveCurrencyForAlphaRouter(
  chain,
  '0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48',
)
if (!currencyIn || !currencyOut) {
  console.error('currency resolve failed')
  process.exit(1)
}

const amount = CurrencyAmount.fromRawAmount(currencyIn, '10000000000000000')
const provider = getRpcProviderByChainId(1)
if (!provider) {
  console.error('no RPC provider')
  process.exit(1)
}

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

try {
  const swapRoute = await router.route(amount, currencyOut, TradeType.EXACT_INPUT, undefined, {
    protocols: [Protocol.V4],
  })
  console.log('sorDirect quote', swapRoute?.quote.quotient.toString() ?? 'null')
} catch (e) {
  console.error('sorDirect FAIL', e instanceof Error ? e.message : e)
}

const req = {
  tokenIn: 'ETH',
  tokenInChainId: 1,
  tokenOut: '0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48',
  tokenOutChainId: 1,
  amount: '10000000000000000',
  type: 'EXACT_INPUT' as const,
  intent: 'quote' as const,
  configs: [{ routingType: 'CLASSIC' as const, protocols: ['V4'] }],
}

try {
  const res = await generateQuoteAlphaRouter(req, { universalRouterVersion: '2.0' })
  if (isClassicUraResponse(res)) {
    console.log('alpha routeLen', res.quote.route.length, 'quote', res.quote.quote)
  } else {
    console.log('alpha routing', res.routing, '(non-CLASSIC quote shape)')
  }
} catch (e) {
  console.error('alpha THROW', e instanceof Error ? e.message : String(e))
}

await teardownAlphaRouter()
process.exit(0)
