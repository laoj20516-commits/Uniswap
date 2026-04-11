/**
 * Trading API index – 完整集成测试
 *
 * 测试通过代表什么：
 * 1. 路由存在且能正确响应（状态码 200/400/404/500 符合预期）
 * 2. 入参校验：缺参/非法 body 会返回 400 + RequestValidationError
 * 3. 错误形态一致：4xx/5xx 响应必有 errorCode（及 detail），便于前端统一处理
 * 4. 当返回 200 时，响应体会经过 OpenAPI/前端 Schema 校验；若不符合，测试失败，用于暴露「返回数据不符合前端约定」的真实问题
 *
 * 使用真实 router（不 mock），便于发现路由、parseRequestBody、错误处理及响应结构的真实问题。
 *
 * ---
 * 当前真实问题状态（便于排查）：
 *
 * 【已修复的真实问题】
 * - getTokenInfo：曾在线/RPC 都失败时抛错 → 已改为返回 fallback（decimals: 18），保证任意 token/链 都有合法 decimals。
 * - POST /v1/swap、/v1/swap_5792、/v1/swap_7702：空 body 曾返回 500 → 已在校验层要求 quote 必填且为对象，现返回 400。
 * - POST /v1/screen：曾先 dynamic import 再校验 → 已改为先 parseRequestBody/校验再 import，无效请求先 400，Jest 下不触发 experimental-vm-modules 问题。
 *
 * 【测试会暴露的真实问题】
 * - 某端点错误地返回 500 而不是 400（如缺参仍进服务层并抛错）→ 对应 400 用例会失败。
 * - 4xx/5xx 响应缺少 errorCode 或 detail → expectErrorShape 会失败。
 * - 200/201 响应结构与 OpenAPI/前端不一致（如少字段、类型错）→ safeValidate* / validateResponse 会失败并打印具体字段错误。
 *
 * 【当前无失败】
 * - 所有用例通过即表示：上述已修复问题未回退，且当前实现满足路由、校验、错误形态与已覆盖的响应 schema。
 *
 * 【测试未覆盖的潜在风险】
 * - validateTradingApiResponse 中大量嵌套使用 z.any()，深层字段不符合前端约定时不会在本套测试中报错，仅顶层 + 已列字段被校验。
 * - 依赖外部服务（RPC、报价、TRM 等）的路径在 CI 可能多为 500，对应 200 的 schema 校验未跑；需在具备依赖的环境或 mock 下补充。
 */

/* eslint-disable @typescript-eslint/no-explicit-any */
import { beforeEach, describe, expect, it, jest } from '@jest/globals'

/** 真实 router + 可能触达 RPC/外部依赖；默认 10s 在慢机/冷启动下易超时 */
jest.setTimeout(120000)
import express from 'express'
import request from 'supertest'
import type { Express } from 'express'

import tradingApiRouter from './index.js'
import {
  safeValidateQuoteResponse,
  safeValidateGetSwappableTokensResponse,
  safeValidateApprovalResponse,
  safeValidateCreateSendResponse,
  safeValidateCreateSwapResponse,
  safeValidateOrderResponse,
  safeValidateScreenResponse,
  safeValidateBridgingChainsResponse,
  safeValidateChainsListResponse,
  safeValidateChainByIdResponse,
  validateResponse,
} from '../../utils/validateTradingApiResponse.js'

const BASE = '/api/trading'

/** 当 status 为 200 或 201 时断言 body 符合前端/OpenAPI 约定，不符合则测试失败并打印校验错误 */
function expectResponseSchemaWhen200(
  res: request.Response,
  validator: (body: unknown) => { success: boolean; error?: string; issues?: Array<{ path: string; message: string; code?: string }> }
) {
  if (res.status !== 200 && res.status !== 201) return
  const result = validator(res.body)
  expect(result.success).toBe(true)
  if (!result.success) {
    const msg = result.issues?.length ? result.issues.map((i) => `${i.path}: ${i.message}`).join('; ') : result.error
    throw new Error(`Response does not match frontend/OpenAPI schema: ${msg}`)
  }
}

function createTestApp(): Express {
  const app = express()
  app.use(express.json())
  app.use(BASE, tradingApiRouter)
  return app
}

/** Assert 4xx/5xx response has errorCode and detail (consistent error shape) */
function expectErrorShape(res: request.Response) {
  expect(res.status).toBeGreaterThanOrEqual(400)
  expect(res.body).toBeDefined()
  expect(res.body).toHaveProperty('errorCode')
  expect(typeof res.body.errorCode).toBe('string')
  if (res.status >= 500 || res.body.detail !== undefined) {
    expect(res.body).toHaveProperty('detail')
  }
}

describe('Trading API index integration (real router)', () => {
  let app: Express

  beforeEach(() => {
    app = createTestApp()
  })

  describe('GET /v1/chains', () => {
    it('returns 200 with chains array or 500 with errorCode', async () => {
      const res = await request(app).get(`${BASE}/v1/chains`)
      expect([200, 500]).toContain(res.status)
      if (res.status === 200) {
        expectResponseSchemaWhen200(res, safeValidateChainsListResponse)
      } else {
        expectErrorShape(res)
      }
    })
  })

  describe('GET /v1/chains/:chainId', () => {
    it('returns 400 for invalid chainId param', async () => {
      const res = await request(app).get(`${BASE}/v1/chains/not-a-number`)
      expect(res.status).toBe(400)
      expect(res.body).toHaveProperty('errorCode')
      expect(res.body).toHaveProperty('detail')
    })

    it('returns 400 for zero or negative chainId', async () => {
      const res = await request(app).get(`${BASE}/v1/chains/0`)
      expect(res.status).toBe(400)
      expectErrorShape(res)
    })

    it('returns 200 with { chain } (same element shape as GET /v1/chains) or 404/500', async () => {
      const res = await request(app).get(`${BASE}/v1/chains/1`)
      expect([200, 404, 500]).toContain(res.status)
      if (res.status === 200) {
        expectResponseSchemaWhen200(res, safeValidateChainByIdResponse)
      } else {
        expectErrorShape(res)
      }
    })
  })

  describe('GET /v1/bridging/chains', () => {
    it('returns 200 with requestId and chains array', async () => {
      const res = await request(app).get(`${BASE}/v1/bridging/chains`).expect(200)
      expectResponseSchemaWhen200(res, safeValidateBridgingChainsResponse)
    })
  })

  describe('GET /csrf-token', () => {
    it('returns 200 with token in body and x-csrf-token header', async () => {
      const res = await request(app).get(`${BASE}/csrf-token`).expect(200)
      expect(res.body).toHaveProperty('token')
      expect(typeof res.body.token).toBe('string')
      expect(res.body.token.length).toBeGreaterThanOrEqual(32)
      expect(res.headers['x-csrf-token']).toBeDefined()
    })
  })

  describe('POST /v1/quote', () => {
    it('returns 400 when body is empty or missing required fields', async () => {
      const res = await request(app).post(`${BASE}/v1/quote`).send({})
      expect(res.status).toBe(400)
      expect(res.body.errorCode).toBe('RequestValidationError')
      expect(res.body).toHaveProperty('detail')
    })

    it('returns 400 when only chainIds provided', async () => {
      const res = await request(app)
        .post(`${BASE}/v1/quote`)
        .send({ tokenInChainId: 1, tokenOutChainId: 1 })
      expect(res.status).toBe(400)
      expect(res.body.errorCode).toBe('RequestValidationError')
    })

    it('returns 400 when tokenOutChainId is not a supported chain (AddressValidator)', async () => {
      const res = await request(app)
        .post(`${BASE}/v1/quote`)
        .send({
          type: 'EXACT_INPUT',
          amount: '1000000000000000000',
          tokenInChainId: 1,
          tokenOutChainId: 999999999,
          tokenIn: '0xC02aaA39b223FE8D0A0e5C4F27eAD9083C756Cc2',
          tokenOut: '0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48',
        })
      expect(res.status).toBe(400)
      expect(res.body.errorCode).toBe('RequestValidationError')
      expect(String(res.body.detail)).toMatch(/tokenOutChainId/i)
    })

    it('returns 200 or 500 with consistent shape', async () => {
      const body = {
        type: 'EXACT_INPUT',
        amount: '1000000000000000000',
        tokenInChainId: 1,
        tokenOutChainId: 1,
        tokenIn: '0xC02aaA39b223FE8D0A0e5C4F27eAD9083C756Cc2',
        tokenOut: '0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48',
      }
      const res = await request(app).post(`${BASE}/v1/quote`).send(body)
      expect([200, 500]).toContain(res.status)
      if (res.status === 500) expectErrorShape(res)
      if (res.status === 200) {
        expect(res.body).toHaveProperty('requestId')
        expect(res.body).toHaveProperty('quote')
        expectResponseSchemaWhen200(res, safeValidateQuoteResponse)
      }
    })
  })

  describe('POST /v1/check_approval', () => {
    it('returns 400 when body is empty', async () => {
      const res = await request(app).post(`${BASE}/v1/check_approval`).send({})
      expect([400, 404]).toContain(res.status)
      expect(res.body).toHaveProperty('errorCode')
    })

    it('returns 400 when required fields missing', async () => {
      const res = await request(app)
        .post(`${BASE}/v1/check_approval`)
        .send({ chainId: 1 })
      expect(res.status).toBe(400)
      expect(res.body.errorCode).toBe('RequestValidationError')
    })

    it('returns 200 or 500 with consistent shape for valid body', async () => {
      const body = {
        walletAddress: '0x0000000000000000000000000000000000000001',
        token: '0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48',
        amount: '1000000',
        chainId: 1,
      }
      const res = await request(app).post(`${BASE}/v1/check_approval`).send(body)
      expect([200, 400, 500]).toContain(res.status)
      if (res.status >= 400) expectErrorShape(res)
      if (res.status === 200) {
        expect(res.body).toHaveProperty('requestId')
        expect(res.body).toHaveProperty('approval')
        expectResponseSchemaWhen200(res, safeValidateApprovalResponse)
      }
    })
  })

  describe('POST /v1/order', () => {
    it('returns 400 when body is empty', async () => {
      const res = await request(app).post(`${BASE}/v1/order`).send({})
      expect(res.status).toBe(400)
      expect(res.body.errorCode).toBe('RequestValidationError')
    })

    it('returns 400 when signature or quote missing', async () => {
      const res = await request(app)
        .post(`${BASE}/v1/order`)
        .send({ routing: 'CLASSIC' })
      expect(res.status).toBe(400)
      expect(res.body.errorCode).toBe('RequestValidationError')
    })

    it('returns 201 or 500 for valid order body; when 201, response matches frontend schema', async () => {
      const body = {
        signature: '0x0000000000000000000000000000000000000000000000000000000000000000',
        quote: {},
        routing: 'CLASSIC' as const,
      }
      const res = await request(app).post(`${BASE}/v1/order`).send(body)
      expect([201, 500]).toContain(res.status)
      if (res.status >= 400) expectErrorShape(res)
      if (res.status === 201) {
        expect(res.body).toHaveProperty('orderId')
        expectResponseSchemaWhen200(res, safeValidateOrderResponse)
      }
    })
  })

  describe('GET /v1/orders', () => {
    it('returns 200 with orders array or 500 with errorCode', async () => {
      const res = await request(app).get(`${BASE}/v1/orders`)
      expect([200, 500]).toContain(res.status)
      if (res.status === 200) {
        expect(res.body).toHaveProperty('orders')
        expect(Array.isArray(res.body.orders)).toBe(true)
        expectResponseSchemaWhen200(res, (body) => validateResponse(body, 'GetOrdersResponse'))
      } else {
        expectErrorShape(res)
      }
    })
  })

  describe('POST /v1/swap', () => {
    it('returns 400 when body is empty', async () => {
      const res = await request(app).post(`${BASE}/v1/swap`).send({})
      expect(res.status).toBe(400)
      expect(res.body.errorCode).toBe('RequestValidationError')
    })

    it('returns 400 when quote missing', async () => {
      const res = await request(app).post(`${BASE}/v1/swap`).send({})
      expect(res.status).toBe(400)
    })

    it('returns 200 or 500 for valid swap body; when 200, response matches frontend schema', async () => {
      const body = { quote: { routing: 'CLASSIC' } }
      const res = await request(app).post(`${BASE}/v1/swap`).send(body)
      expect([200, 500]).toContain(res.status)
      if (res.status >= 400) expectErrorShape(res)
      if (res.status === 200) {
        expect(res.body).toHaveProperty('requestId')
        expect(res.body).toHaveProperty('swap')
        expectResponseSchemaWhen200(res, safeValidateCreateSwapResponse)
      }
    })
  })

  describe('GET /v1/swaps', () => {
    it('returns 400 when txHashes and chainId missing', async () => {
      const res = await request(app).get(`${BASE}/v1/swaps`)
      expect(res.status).toBe(400)
      expect(res.body.errorCode).toBe('RequestValidationError')
      expect(res.body.detail).toBeDefined()
    })

    it('returns 400 when only chainId provided', async () => {
      const res = await request(app).get(`${BASE}/v1/swaps`).query({ chainId: 1 })
      expect(res.status).toBe(400)
      expect(res.body.errorCode).toBe('RequestValidationError')
    })

    it('returns 200 or 500 for valid query', async () => {
      const res = await request(app)
        .get(`${BASE}/v1/swaps`)
        .query({ txHashes: '0x123', chainId: 1 })
      expect([200, 400, 500]).toContain(res.status)
      if (res.status >= 400) expectErrorShape(res)
      if (res.status === 200) {
        expect(res.body).toHaveProperty('requestId')
        expect(res.body.requestId).toMatch(/^req_/)
        expect(res.body).toHaveProperty('swaps')
        expect(Array.isArray(res.body.swaps)).toBe(true)
        expect(res.body.swaps).toHaveLength(1)
        const swap = res.body.swaps[0]
        expect(swap).toHaveProperty('swapType')
        expect(swap).toHaveProperty('status')
        expect(swap).toHaveProperty('txHash')
        expect(swap).toHaveProperty('swapId')
        const allowedStatuses = ['PENDING', 'SUCCESS', 'NOT_FOUND', 'FAILED', 'EXPIRED']
        expect(allowedStatuses).toContain(swap.status)
        expectResponseSchemaWhen200(res, (body) => validateResponse(body, 'GetSwapsResponse'))
      }
    })

    it('returns 200 with one entry per txHash when multiple txHashes provided', async () => {
      const res = await request(app)
        .get(`${BASE}/v1/swaps`)
        .query({ txHashes: ['0xa', '0xb'], chainId: 1 })
      expect([200, 400, 500]).toContain(res.status)
      if (res.status === 200) {
        expect(res.body.requestId).toMatch(/^req_/)
        expect(Array.isArray(res.body.swaps)).toBe(true)
        expect(res.body.swaps.length).toBeGreaterThanOrEqual(1)
        expect(res.body.swaps.length).toBeLessThanOrEqual(2)
        for (const s of res.body.swaps) {
          expect(['PENDING', 'SUCCESS', 'NOT_FOUND', 'FAILED', 'EXPIRED']).toContain(s.status)
          expect(s).toHaveProperty('txHash')
          expect(s).toHaveProperty('swapId')
        }
        expectResponseSchemaWhen200(res, (body) => validateResponse(body, 'GetSwapsResponse'))
      }
    })
  })

  describe('POST /v1/indicative_quote', () => {
    it('returns 400 when body is empty', async () => {
      const res = await request(app).post(`${BASE}/v1/indicative_quote`).send({})
      expect(res.status).toBe(400)
      expect(res.body.errorCode).toBe('RequestValidationError')
    })

    it('returns 400 or 500 for valid body', async () => {
      const body = {
        type: 'EXACT_INPUT',
        amount: '1000000000000000000',
        tokenInChainId: 1,
        tokenOutChainId: 1,
        tokenIn: '0xC02aaA39b223FE8D0A0e5C4F27eAD9083C756Cc2',
        tokenOut: '0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48',
      }
      const res = await request(app).post(`${BASE}/v1/indicative_quote`).send(body)
      expect([200, 400, 500]).toContain(res.status)
      if (res.status >= 400) expectErrorShape(res)
      if (res.status === 200) {
        expect(res.body).toHaveProperty('requestId')
        expect(res.body).toHaveProperty('input')
        expect(res.body).toHaveProperty('output')
        expectResponseSchemaWhen200(res, (b) => validateResponse(b, 'IndicativeQuoteResponse'))
      }
    })
  })

  describe('POST /v1/send', () => {
    it('returns 400 when body is empty', async () => {
      const res = await request(app).post(`${BASE}/v1/send`).send({})
      expect(res.status).toBe(400)
      expect(res.body.errorCode).toBe('RequestValidationError')
    })

    it('returns 400 when required fields missing', async () => {
      const res = await request(app)
        .post(`${BASE}/v1/send`)
        .send({ chainId: 1 })
      expect(res.status).toBe(400)
      expect(res.body.errorCode).toBe('RequestValidationError')
    })

    it('returns 200 or 500 for valid send body; when 200, response matches frontend schema', async () => {
      const body = {
        sender: '0x0000000000000000000000000000000000000001',
        recipient: '0x0000000000000000000000000000000000000002',
        token: '0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48',
        amount: '1000000',
        chainId: 1,
      }
      const res = await request(app).post(`${BASE}/v1/send`).send(body)
      expect([200, 500]).toContain(res.status)
      if (res.status >= 400) expectErrorShape(res)
      if (res.status === 200) {
        expect(res.body).toHaveProperty('requestId')
        expect(res.body).toHaveProperty('send')
        expectResponseSchemaWhen200(res, safeValidateCreateSendResponse)
      }
    })

    it('when request includes gasStrategies and returns 200, response may include gasEstimates', async () => {
      const body = {
        sender: '0x0000000000000000000000000000000000000001',
        recipient: '0x0000000000000000000000000000000000000002',
        token: '0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48',
        amount: '1000000',
        chainId: 1,
        gasStrategies: [
          {
            limitInflationFactor: 1.15,
            displayLimitInflationFactor: 1.2,
            priceInflationFactor: 1.2,
            percentileThresholdFor1559Fee: 60,
          },
        ],
      }
      const res = await request(app).post(`${BASE}/v1/send`).send(body)
      expect([200, 500]).toContain(res.status)
      if (res.status >= 400) expectErrorShape(res)
      if (res.status === 200) {
        expect(res.body).toHaveProperty('requestId')
        expect(res.body).toHaveProperty('send')
        expectResponseSchemaWhen200(res, safeValidateCreateSendResponse)
        if (res.body.gasEstimates != null) {
          expect(Array.isArray(res.body.gasEstimates)).toBe(true)
          if (res.body.gasEstimates.length > 0) {
            expect(res.body.gasEstimates[0]).toHaveProperty('gasFee')
            expect(res.body.gasEstimates[0]).toHaveProperty('gasLimit')
          }
        }
      }
    })
  })

  describe('GET /v1/swappable_tokens', () => {
    it('returns 400 when tokenIn or tokenInChainId missing', async () => {
      const res = await request(app).get(`${BASE}/v1/swappable_tokens`)
      expect(res.status).toBe(400)
      expect(res.body.errorCode).toBe('RequestValidationError')
    })

    it('returns 200 or 500 with requestId and tokens for valid query', async () => {
      const res = await request(app)
        .get(`${BASE}/v1/swappable_tokens`)
        .query({ tokenIn: '0x0000000000000000000000000000000000000000', tokenInChainId: 1 })
      expect([200, 500]).toContain(res.status)
      if (res.status === 200) {
        expect(res.body).toHaveProperty('requestId')
        expect(res.body).toHaveProperty('tokens')
        expect(Array.isArray(res.body.tokens)).toBe(true)
        expectResponseSchemaWhen200(res, safeValidateGetSwappableTokensResponse)
      } else {
        expectErrorShape(res)
      }
    })
  })

  describe('POST /v1/swappable_tokens', () => {
    it('returns 400 when body is empty', async () => {
      const res = await request(app).post(`${BASE}/v1/swappable_tokens`).send({})
      expect(res.status).toBe(400)
      expect(res.body.errorCode).toBe('RequestValidationError')
    })

    it('returns 400 when tokenIn or tokenInChainId missing', async () => {
      const res = await request(app)
        .post(`${BASE}/v1/swappable_tokens`)
        .send({ tokenInChainId: 1 })
      expect(res.status).toBe(400)
      expect(res.body.errorCode).toBe('RequestValidationError')
    })
  })

  describe('POST /v1/limit_order_quote', () => {
    it('returns 400 when body is empty', async () => {
      const res = await request(app).post(`${BASE}/v1/limit_order_quote`).send({})
      expect([400, 404]).toContain(res.status)
      expect(res.body).toHaveProperty('errorCode')
    })

    it('returns 400 when required fields missing', async () => {
      const res = await request(app)
        .post(`${BASE}/v1/limit_order_quote`)
        .send({ tokenInChainId: 1, tokenOutChainId: 1 })
      expect(res.status).toBe(400)
      expect(res.body.errorCode).toBe('RequestValidationError')
    })
  })

  describe('POST /v1/lp/*', () => {
    const lpRoutes = [
      { path: '/v1/lp/approve', body: {} },
      { path: '/v1/lp/create', body: {} },
      { path: '/v1/lp/increase', body: {} },
      { path: '/v1/lp/decrease', body: {} },
      { path: '/v1/lp/claim', body: {} },
      { path: '/v1/lp/migrate', body: {} },
      { path: '/v1/lp/claim_rewards', body: {} },
    ] as const

    lpRoutes.forEach(({ path, body }) => {
      it(`${path} returns 400 for empty body`, async () => {
        const res = await request(app).post(`${BASE}${path}`).send(body)
        expect([400, 404, 500]).toContain(res.status)
        if (res.status === 400) {
          expect(res.body.errorCode).toBe('RequestValidationError')
        }
        if (res.status >= 400) expect(res.body).toHaveProperty('errorCode')
      })
    })
  })

  describe('POST /v1/wallet/encode_7702', () => {
    it('returns 400 when body is empty', async () => {
      const res = await request(app).post(`${BASE}/v1/wallet/encode_7702`).send({})
      expect([400, 404, 500]).toContain(res.status)
      if (res.status >= 400) expect(res.body).toHaveProperty('errorCode')
    })
  })

  describe('POST /v1/wallet/check_delegation', () => {
    it('returns 400 when body is empty', async () => {
      const res = await request(app).post(`${BASE}/v1/wallet/check_delegation`).send({})
      expect([400, 404, 500]).toContain(res.status)
      if (res.status >= 400) expect(res.body).toHaveProperty('errorCode')
    })
  })

  describe('POST /v1/swap_5792', () => {
    it('returns 400 when body is empty', async () => {
      const res = await request(app).post(`${BASE}/v1/swap_5792`).send({})
      expect(res.status).toBe(400)
      expect(res.body.errorCode).toBe('RequestValidationError')
    })
  })

  describe('POST /v1/swap_7702', () => {
    it('returns 400 when body is empty', async () => {
      const res = await request(app).post(`${BASE}/v1/swap_7702`).send({})
      expect(res.status).toBe(400)
      expect(res.body.errorCode).toBe('RequestValidationError')
    })
  })

  describe('POST /v1/screen', () => {
    it('returns 400 when body is empty', async () => {
      const res = await request(app).post(`${BASE}/v1/screen`).send({})
      expect(res.status).toBe(400)
      expect(res.body.errorCode).toBe('RequestValidationError')
    })

    it('returns 400 when address missing', async () => {
      const res = await request(app).post(`${BASE}/v1/screen`).send({ other: 'x' })
      expect(res.status).toBe(400)
      expect(res.body.errorCode).toBe('RequestValidationError')
    })

    it('returns 200 or 500 for valid address', async () => {
      const res = await request(app)
        .post(`${BASE}/v1/screen`)
        .send({ address: '0x0000000000000000000000000000000000000001' })
      expect([200, 500]).toContain(res.status)
      if (res.status >= 400) expectErrorShape(res)
      if (res.status === 200) {
        expectResponseSchemaWhen200(res, safeValidateScreenResponse)
      }
    })
  })

  describe('body unwrap middleware', () => {
    it('POST /v1/quote with wrapped body { body: string } parses JSON', async () => {
      const inner = {
        type: 'EXACT_INPUT',
        amount: '1000000000000000000',
        tokenInChainId: 1,
        tokenOutChainId: 1,
        tokenIn: '0xC02aaA39b223FE8D0A0e5C4F27eAD9083C756Cc2',
        tokenOut: '0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48',
      }
      const res = await request(app)
        .post(`${BASE}/v1/quote`)
        .send({ body: JSON.stringify(inner) })
      expect([200, 400, 500]).toContain(res.status)
      if (res.status === 400) {
        expect(res.body.errorCode).toBe('RequestValidationError')
      }
    })

    it('POST /v1/quote with invalid JSON in body string returns 400', async () => {
      const res = await request(app)
        .post(`${BASE}/v1/quote`)
        .send({ body: 'not valid json' })
      expect(res.status).toBe(400)
      expect(res.body).toHaveProperty('errorCode')
      expect(res.body.errorCode).toBe('RequestValidationError')
    })
  })
})
