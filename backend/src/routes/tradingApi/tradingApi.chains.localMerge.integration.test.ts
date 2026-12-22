/**
 * 慢速集成：不 mock `localDataService`，走 **完整 getLocalTokens 合并**（unified / localTokens / stablecoins /
 * tokenlist / default-token-list）后再经真实 `getAllSupportedChainsInfo` 响应 GET /v1/chains。
 *
 * 与 `tradingApi.smoke.test.ts`（`getLocalTokens` → [] + 主网回退）拆开，避免 smoke 被大 JSON 拖慢。
 * 链顺序与条数对齐 `GQL_MAINNET_CHAIN_IDS`（与 packages/uniswap `SUPPORTED_CHAIN_IDS` / Playwright 所依赖的 interface 一致）。
 *
 * 运行：`yarn workspace backend test:trading-chains-local-merge`
 * 跳过（如无本地数据/CI 精简）：`SKIP_TRADING_CHAINS_LOCAL_MERGE=1`
 */
import { afterAll, beforeEach, describe, expect, it, jest } from '@jest/globals'

import express from 'express'
import request from 'supertest'
import type { Express } from 'express'

import { GQL_MAINNET_CHAIN_IDS } from '../../constants/universeChains.js'
import { clearCaches, getLocalTokens } from '../../graphql/services/localDataService.js'

import tradingApiRouter from './index.js'

const skip =
  process.env.SKIP_TRADING_CHAINS_LOCAL_MERGE === '1' ||
  process.env.SKIP_TRADING_CHAINS_LOCAL_MERGE === 'true'

const describeMerge = skip ? describe.skip : describe

/** 冷合并 + supertest 在慢机/机械盘上可能较久 */
const MERGE_TEST_TIMEOUT_MS = 180_000
const HTTP_TIMEOUT_MS = 120_000

jest.setTimeout(MERGE_TEST_TIMEOUT_MS)

function createTestApp(): Express {
  const app = express()
  app.use(express.json())
  app.use('/api/trading', tradingApiRouter)
  return app
}

describeMerge('Trading API GET /v1/chains (full local token merge, no localDataService mock)', () => {
  beforeEach(() => {
    clearCaches()
  })

  /** 与全量路由加载时模块内延迟清理定时器对齐，避免 Jest teardown 后仍触发 dynamic import */
  afterAll(async () => {
    await new Promise((r) => setTimeout(r, 2100))
  })

  it(
    'getLocalTokens cold merge completes and returns tokens (merge + default-list path)',
    () => {
      clearCaches()
      const merged = getLocalTokens()
      expect(Array.isArray(merged)).toBe(true)
      // 常规 workspace 下至少 default-token-list 会补全；若全无请生成本地 JSON 或设 SKIP_TRADING_CHAINS_LOCAL_MERGE=1
      expect(merged.length).toBeGreaterThan(0)
    },
    MERGE_TEST_TIMEOUT_MS
  )

  it(
    'GET /v1/chains returns 200 and non-empty chains after real chainInfoService path',
    async () => {
      clearCaches()
      const app = createTestApp()
      const res = await request(app).get('/api/trading/v1/chains').timeout(HTTP_TIMEOUT_MS)

      expect(res.status).toBe(200)
      expect(res.body).toHaveProperty('chains')
      expect(Array.isArray(res.body.chains)).toBe(true)
      expect(res.body.chains.length).toBe(GQL_MAINNET_CHAIN_IDS.length)
      const ids = (res.body.chains as Array<{ id: number }>).map((c) => c.id)
      expect(ids).toEqual([...GQL_MAINNET_CHAIN_IDS])
      const first = res.body.chains[0] as Record<string, unknown>
      expect(first).toHaveProperty('id')
    },
    MERGE_TEST_TIMEOUT_MS
  )
})
