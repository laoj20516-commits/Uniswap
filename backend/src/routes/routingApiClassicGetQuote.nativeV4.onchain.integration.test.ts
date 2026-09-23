/**
 * GET /api/quote（Classic）链上集成：真实 generateQuote + AlphaRouter SOR（live mainnet RPC + V4 Quoter）。
 * 交易对与 packages/routing-api `quote.full.ts`「eth -> usdc v4 only protocol」一致。
 * 默认 `yarn test` 第三段（run-backend-tests.mjs）串行跑；也可单独：
 * `yarn workspace backend test:native-v4-classic-integration`
 */
import { loadRepoEnvDefaultsOnce } from '../config/loadRepoEnvDefaults.js'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, jest } from '@jest/globals'
import express, { type NextFunction, type Request, type Response } from 'express'
import request from 'supertest'

import { clearCache } from '../graphql/utils/graphQLcache.js'
import { clearQuoteServiceConfigCache } from '../services/config/quoteServiceConfig.js'
import { clearLocalGraphPoolCache } from '../services/quoteService.multihop.js'
import {
  ensureNativeV4ClassicIntegrationTestEnv,
  formatNativeV4ClassicIntegrationPreflightError,
  isNativeV4ClassicIntegrationRequested,
  pinLiveMainnetRpcForNativeV4Integration,
  restoreNativeV4ClassicIntegrationTestEnv,
  shouldRunNativeV4ClassicIntegrationTests,
  warmNativeV4ClassicIntegrationStack,
} from '../test/helpers/nativeV4ClassicIntegrationGate.js'
import { teardownAlphaRouter } from '../services/quoteAlphaRouter/generateQuoteAlphaRouter.js'
import { resetBackendRouteCache } from '../services/quoteAlphaRouter/backendRouteCache.js'
import { handleRoutingApiClassicGetQuote } from './routingApiClassicGetQuote.js'

loadRepoEnvDefaultsOnce()
ensureNativeV4ClassicIntegrationTestEnv()

jest.setTimeout(240_000)

const integrationRequested = isNativeV4ClassicIntegrationRequested()
const syncPreflightReady = shouldRunNativeV4ClassicIntegrationTests()

if (integrationRequested && !syncPreflightReady) {
  // eslint-disable-next-line no-console -- integration preflight
  console.warn(formatNativeV4ClassicIntegrationPreflightError())
}

const describeNativeV4Onchain =
  integrationRequested && syncPreflightReady ? describe : describe.skip

const USDC_MAINNET = '0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48'
const ZERO_NATIVE = '0x0000000000000000000000000000000000000000'
const WETH_MAINNET = '0xc02aaa39b223fe8d0a0e5c4f27ead9083c756cc2'

function createClassicQuoteApp(): express.Express {
  const app = express()
  app.get('/api/quote', (req: Request, res: Response, next: NextFunction) => {
    void handleRoutingApiClassicGetQuote(req, res).catch(next)
  })
  return app
}

describeNativeV4Onchain(
  'GET /api/quote classic native v4 (on-chain; mainnet RPC + V4 Quoter)',
  () => {
    let app: express.Express

    beforeAll(async () => {
      const pinned = await pinLiveMainnetRpcForNativeV4Integration()
      if (!pinned) {
        throw new Error(
          '[nativeV4 onchain integration] No mainnet RPC passed ethers probe.',
        )
      }
      await warmNativeV4ClassicIntegrationStack()
    })

    beforeEach(() => {
      // Keep pinned live JsonRpcProvider — do not teardownAlphaRouter here (cold SOR > 35s budget).
      ensureNativeV4ClassicIntegrationTestEnv()
      resetBackendRouteCache()
      clearCache()
      clearQuoteServiceConfigCache()
      clearLocalGraphPoolCache()
      app = createClassicQuoteApp()
    })

    it('returns 200, v4-pool route, native 0x0 tokenIn, hitsCachedRoutes false for protocols=v4 only', async () => {
      const qs = new URLSearchParams({
        tokenInAddress: 'ETH',
        tokenInChainId: '1',
        tokenOutAddress: USDC_MAINNET,
        tokenOutChainId: '1',
        amount: '10000000000000000',
        type: 'exactIn',
        protocols: 'v4',
      })

      const res = await request(app)
        .get(`/api/quote?${qs.toString()}`)
        .set('x-universal-router-version', '2.0')

      if (res.status !== 200) {
        // Surface production error body — do not mask with a bare status assertion.
        // eslint-disable-next-line no-console -- integration failure diagnostics
        console.error('[nativeV4 onchain] unexpected status', res.status, JSON.stringify(res.body))
      }
      expect(res.status).toBe(200)
      expect(Array.isArray(res.body.route)).toBe(true)
      expect(res.body.route.length).toBeGreaterThan(0)
      const firstHop = res.body.route[0]?.[0]
      expect(firstHop?.type).toBe('v4-pool')

      let nativeOrWrapped = false
      for (const leg of res.body.route as Array<Array<{ tokenIn?: { address?: string } }>>) {
        for (const pool of leg) {
          const a = pool.tokenIn?.address
          if (!a) {
            continue
          }
          const al = a.toLowerCase()
          if (al === ZERO_NATIVE || al === WETH_MAINNET) {
            nativeOrWrapped = true
          }
        }
      }
      expect(nativeOrWrapped).toBe(true)
      expect(res.body.hitsCachedRoutes).toBe(false)
      expect(res.body.quote).toBeDefined()
      expect(res.body.quote).not.toBe('0')
    })

    afterEach(() => {
      resetBackendRouteCache()
    })

    afterAll(async () => {
      await teardownAlphaRouter()
      restoreNativeV4ClassicIntegrationTestEnv()
    })
  },
)
