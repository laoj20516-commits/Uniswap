/* eslint-disable no-console -- debug script */
import express from 'express'
import request from 'supertest'
import { loadRepoEnvDefaultsOnce } from '../src/config/loadRepoEnvDefaults.js'
import { handleRoutingApiClassicGetQuote } from '../src/routes/routingApiClassicGetQuote.js'
import { teardownAlphaRouter } from '../src/services/quoteAlphaRouter/generateQuoteAlphaRouter.js'
import { getUnifiedRoutingQuoteProvider } from '../src/services/unifiedRoutingQuoteMode.js'
import {
  ensureNativeV4ClassicIntegrationTestEnv,
  getMainnetRpcUrlForNativeV4Tests,
  pinLiveMainnetRpcForNativeV4Integration,
} from '../src/test/helpers/nativeV4ClassicIntegrationGate.js'

loadRepoEnvDefaultsOnce()
ensureNativeV4ClassicIntegrationTestEnv()
const pinned = await pinLiveMainnetRpcForNativeV4Integration(8_000)
console.log('pinned', pinned, 'rpc', getMainnetRpcUrlForNativeV4Tests())
console.log('provider', getUnifiedRoutingQuoteProvider())
console.log('USE_LOCAL_ONLY', process.env.USE_LOCAL_ONLY)
console.log('ALPHA_ROUTER_TIMEOUT_MS', process.env.ALPHA_ROUTER_TIMEOUT_MS)
await teardownAlphaRouter()

const app = express()
app.get('/api/quote', (req, res, next) => {
  void handleRoutingApiClassicGetQuote(req, res).catch(next)
})

const USDC = '0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48'
const qs = new URLSearchParams({
  tokenInAddress: 'ETH',
  tokenInChainId: '1',
  tokenOutAddress: USDC,
  tokenOutChainId: '1',
  amount: '10000000000000000',
  type: 'exactIn',
  protocols: 'v4',
})

const res = await request(app)
  .get(`/api/quote?${qs.toString()}`)
  .set('x-universal-router-version', '2.0')
console.log('status', res.status)
console.log('routeLen', res.body.route?.length, 'quote', res.body.quote)
await teardownAlphaRouter()
process.exit(0)
