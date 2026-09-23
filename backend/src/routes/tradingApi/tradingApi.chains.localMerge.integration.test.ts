/**
 * 慢速集成：不 mock `localDataService`，验证 **getLocalTokens 冷合并** 与 GET /v1/chains 契约。
 *
 * GET /v1/chains 生产路径按 `GQL_MAINNET_CHAINS` 固定顺序返回（不阻塞在 token 合并上）；
 * 本文件仍单独测 `getLocalTokens()` 合并与 chains 数组形状/顺序与前端一致。
 *
 * 运行：`yarn workspace backend test:trading-chains-local-merge`
 * 跳过：`SKIP_TRADING_CHAINS_LOCAL_MERGE=1`
 */
import { afterAll, describe, expect, it, jest } from '@jest/globals'

import express from 'express'
import request from 'supertest'
import type { Express } from 'express'

import { GQL_MAINNET_CHAIN_IDS } from '../../constants/universeChains.js'
import {
  clearCaches,
  getLocalTokens,
} from '../../graphql/services/localDataService.js'

import tradingApiRouter from './index.js'

const skip =
  process.env.SKIP_TRADING_CHAINS_LOCAL_MERGE === '1' ||
  process.env.SKIP_TRADING_CHAINS_LOCAL_MERGE === 'true'

const describeMerge = skip ? describe.skip : describe

const MERGE_TEST_TIMEOUT_MS = 180_000

jest.setTimeout(MERGE_TEST_TIMEOUT_MS)

function createTestApp(): Express {
  const app = express()
  app.use(express.json())
  app.use('/api/trading', tradingApiRouter)
  return app
}

describeMerge('Trading API GET /v1/chains (full local token merge, no localDataService mock)', () => {
  afterAll(async () => {
    await new Promise((r) => setTimeout(r, 2100))
  })

  it(
    'getLocalTokens cold merge completes and returns tokens (merge + default-list path)',
    () => {
      clearCaches()
      const merged = getLocalTokens()
      expect(Array.isArray(merged)).toBe(true)
      expect(merged.length).toBeGreaterThan(0)
    },
    MERGE_TEST_TIMEOUT_MS,
  )

  it(
    'GET /v1/chains returns 200 and GQL mainnet chain list within HTTP SLA',
    async () => {
      const app = createTestApp()
      const res = await request(app)
        .get('/api/trading/v1/chains')
        .timeout(MERGE_TEST_TIMEOUT_MS)

      expect(res.status).toBe(200)
      expect(res.body).toHaveProperty('chains')
      expect(Array.isArray(res.body.chains)).toBe(true)
      expect(res.body.chains.length).toBe(GQL_MAINNET_CHAIN_IDS.length)
      const ids = (res.body.chains as Array<{ id: number }>).map((c) => c.id)
      expect(ids).toEqual([...GQL_MAINNET_CHAIN_IDS])
      const first = res.body.chains[0] as Record<string, unknown>
      expect(first).toHaveProperty('id')
    },
    MERGE_TEST_TIMEOUT_MS,
  )
})
