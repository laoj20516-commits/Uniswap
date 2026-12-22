/**
 * Permit2 路由：健康检查、列表、提交、状态查询。
 * 运行：yarn workspace backend test --testPathPattern=permit2\\.test
 *
 * 类型收窄：使用 `jest.mocked(...)`（Jest 29 在 `jest` 对象上提供），与同仓库
 * `routingApiClassicGetQuote.test.ts`、`exploreStatsService.test.ts` 等一致。
 * 勿从 `@jest/globals` 解构 `mocked`——该包在部分配置下不导出独立 `mocked`。
 *
 * DB / Contract 在边界用 `jest.mock` 替换，以便 HTTP 行为可重复、快速；
 * 真实 TypeORM + 链上 RPC 属于集成测试范畴，需单独环境与更长超时。
 *
 * Permit2 合约类型与 `packages/permit2-sdk` 中 `AllowanceProvider` 一致：同一
 * {@link PERMIT2_INTERFACE}，`allowance` 返回与链上相同的 uint160/uint48/uint256（见 Jest mock）。
 *
 * 默认 Jest preset 为 10s；本文件含 HTTP + TypeORM mock 边界，全量并行 suite 下适当放宽。
 */
import { describe, it, expect, beforeEach, afterEach, jest } from '@jest/globals'

jest.setTimeout(30_000)
import express, { type Express } from 'express'
import request from 'supertest'
import { BigNumber } from '@ethersproject/bignumber'
import { Contract } from '@ethersproject/contracts'
import { PERMIT2_INTERFACE } from '../utils/permit2Interface.js'
import { IsNull, LessThan, UpdateResult, type Repository } from 'typeorm'
import AppDataSource from '../ormconfig.js'
import type { PermitSigEntity } from '../entities/PermitSig.js'
import { setRpcProviderOverride, clearRpcProviderOverride } from '../utils/rpc.js'

/** `jest.mock('@ethersproject/contracts')` 在运行时将 `Contract` 换为 `jest.fn()`；此处仅作调用侧类型。 */
type MockPermit2ContractCtor = jest.Mock

jest.mock('../ormconfig.js', () => ({
  __esModule: true,
  default: {
    getRepository: jest.fn(),
  },
}))

jest.mock('@ethersproject/contracts', () => ({
  Contract: jest.fn(),
}))

jest.mock('../utils/verifyPermit.js', () => ({
  isValidPermit2Signature: jest.fn(async () => true),
}))

jest.mock('../utils/permit2SubmitVerify.js', () => {
  const actual = jest.requireActual<typeof import('../utils/permit2SubmitVerify.js')>('../utils/permit2SubmitVerify.js')
  return {
    isFullPermitData: actual.isFullPermitData,
    parsePositiveChainId: actual.parsePositiveChainId,
    /** 实现须在 `beforeEach` 里用 `mockResolvedValue` 设置：`resetMocks` 会清空工厂里的默认实现 */
    verifyPermit2Submittal: jest.fn(),
  }
})

import permit2Router from './permit2.js'
import { verifyPermit2Submittal } from '../utils/permit2SubmitVerify.js'
import { getPermit2AllowanceSpenderAddress } from '../utils/permit2address.js'

/** 路由只读 `nonce` 等少数字段；用实体类型收窄测试桩（不经 `unknown`）。 */
function permitSigRowForStatusQuery(
  partial: Pick<PermitSigEntity, 'nonce'> & Partial<PermitSigEntity>
): PermitSigEntity {
  return partial as PermitSigEntity
}

function stubPermitSigRepository(stub: {
  findAndCount: Repository<PermitSigEntity>['findAndCount']
  findOne: Repository<PermitSigEntity>['findOne']
  update: Repository<PermitSigEntity>['update']
  createQueryBuilder: Repository<PermitSigEntity>['createQueryBuilder']
}): Repository<PermitSigEntity> {
  return stub as Repository<PermitSigEntity>
}

function updateResult(affected: number): UpdateResult {
  const result = new UpdateResult()
  result.affected = affected
  return result
}

const mutableEnv = (): Record<string, string | undefined> => process.env as Record<string, string | undefined>

function createApp(): Express {
  const app = express()
  app.use(express.json())
  app.use(permit2Router)
  return app
}

describe('permit2 routes', () => {
  const env = mutableEnv()
  let app: Express
  let mockPermit2ContractCtor: MockPermit2ContractCtor
  let mockFindAndCount: jest.MockedFunction<Repository<PermitSigEntity>['findAndCount']>
  let mockFindOne: jest.MockedFunction<Repository<PermitSigEntity>['findOne']>
  let mockUpdate: jest.MockedFunction<Repository<PermitSigEntity>['update']>
  let mockExecute: jest.MockedFunction<() => Promise<void>>
  let mockCreateQueryBuilder: jest.MockedFunction<Repository<PermitSigEntity>['createQueryBuilder']>

  beforeEach(() => {
    env.API_KEY = 'test-api-key'
    delete env.PERMIT2_ALWAYS_SIGN
    delete env.PERMIT2_PUBLISH_API_KEY
    delete env.EXPOSE_API_KEY_ON_UNAUTHORIZED
    delete env.PERMIT2_SKIP_SIGNATURE_VERIFICATION

    jest.mocked(verifyPermit2Submittal).mockResolvedValue(true)

    mockFindAndCount = jest.fn()
    mockFindOne = jest.fn()
    mockUpdate = jest.fn<Repository<PermitSigEntity>['update']>().mockResolvedValue(updateResult(0))
    mockExecute = jest.fn<() => Promise<void>>().mockResolvedValue(undefined)
    // 链尾 `.updateEntity(false)` 不可省：SQLite 这类无 RETURNING 的驱动在 `.orIgnore()`
    // 命中唯一键时，TypeORM 默认会试图按 `id` 回填实体 → 抛
    // `Cannot update entity because entity id is not set in the entity`。
    // 本测试显式断言该方法被调到，回归此 500。
    mockCreateQueryBuilder = jest.fn().mockImplementation(() => ({
      insert: jest.fn().mockReturnValue({
        into: jest.fn().mockReturnValue({
          values: jest.fn().mockReturnValue({
            orIgnore: jest.fn().mockReturnValue({
              updateEntity: jest.fn().mockReturnValue({
                execute: mockExecute,
              }),
            }),
          }),
        }),
      }),
    })) as jest.MockedFunction<Repository<PermitSigEntity>['createQueryBuilder']>

    jest.mocked(AppDataSource.getRepository).mockReturnValue(
      stubPermitSigRepository({
        findAndCount: mockFindAndCount,
        findOne: mockFindOne,
        update: mockUpdate,
        createQueryBuilder: mockCreateQueryBuilder,
      })
    )

    // @ts-expect-error — 静态类型仍为 `typeof Contract`，与 Jest 替换后的运行时一致（见上）
    mockPermit2ContractCtor = Contract
    const allowanceMock = jest
      .fn<
        (
          owner: string,
          token: string,
          spender: string
        ) => Promise<[BigNumber, BigNumber, BigNumber]>
      >()
      .mockResolvedValue([BigNumber.from(0), BigNumber.from(0), BigNumber.from(99)])
    // 路由仅调用 `allowance`；与 `@laotl5342/permit2-sdk` AllowanceProvider 使用同一 PERMIT2_INTERFACE 语义。
    mockPermit2ContractCtor.mockImplementation(() => ({ allowance: allowanceMock }))

    app = createApp()
  })

  afterEach(() => {
    clearRpcProviderOverride()
    jest.clearAllMocks()
  })

  it('should return 200 and status payload for GET /health', async () => {
    const res = await request(app).get('/health').expect(200).expect('Content-Type', /json/)
    expect(res.body.status).toBe('ok')
    expect(typeof res.body.timestamp).toBe('string')
  })

  it('should 404 for GET /bootstrap when PERMIT2_PUBLISH_API_KEY is not true', async () => {
    const res = await request(app).get('/bootstrap').expect(404)
    expect(res.body.error).toBe('Not found')
  })

  it('should 200 with apiKey for GET /bootstrap when PERMIT2_PUBLISH_API_KEY=true', async () => {
    env.PERMIT2_PUBLISH_API_KEY = 'true'
    env.API_KEY = 'published-key'
    const res = await request(app).get('/bootstrap').expect(200)
    expect(res.body).toEqual({ apiKey: 'published-key' })
  })

  it('should 503 for GET /bootstrap when publish enabled but API_KEY missing', async () => {
    env.PERMIT2_PUBLISH_API_KEY = 'true'
    delete env.API_KEY
    const res = await request(app).get('/bootstrap').expect(503)
    expect(res.body.error).toMatch(/not configured/)
  })

  it('should 500 for GET /list when API_KEY is not configured', async () => {
    delete env.API_KEY
    const res = await request(app).get('/list').expect(500)
    expect(res.body.error).toMatch(/API_KEY/)
  })

  it('should 401 for GET /list when x-api-key is wrong without leaking key by default', async () => {
    const res = await request(app).get('/list').set('x-api-key', 'wrong').expect(401)
    expect(res.body.error).toBe('UNAUTHORIZED')
    expect(res.body.expectedKey).toBeUndefined()
  })

  it('should 401 with expectedKey when EXPOSE_API_KEY_ON_UNAUTHORIZED=true (legacy)', async () => {
    env.EXPOSE_API_KEY_ON_UNAUTHORIZED = 'true'
    const res = await request(app).get('/list').set('x-api-key', 'wrong').expect(401)
    expect(res.body.error).toBe('UNAUTHORIZED')
    expect(res.body.expectedKey).toBe('test-api-key')
  })

  it('should expose PERMIT2_INTERFACE.allowance from permit2-sdk (same stack as AllowanceProvider)', () => {
    expect(PERMIT2_INTERFACE.getFunction('allowance')).toBeDefined()
  })

  it('should return paginated rows for GET /list with valid api key', async () => {
    mockFindAndCount.mockResolvedValue([[{ id: 1 } as PermitSigEntity], 1])
    const res = await request(app)
      .get('/list?page=1&limit=10')
      .set('x-api-key', 'test-api-key')
      .expect(200)

    expect(res.body).toEqual({
      total: 1,
      page: 1,
      limit: 10,
      rows: [{ id: 1 }],
    })
    expect(mockFindAndCount).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {},
        order: { id: 'DESC' },
        take: 10,
        skip: 0,
      })
    )
  })

  it('should apply filters and clamp pagination for GET /list', async () => {
    mockFindAndCount.mockResolvedValue([[], 0])
    await request(app)
      .get('/list?address=0xABC&chainId=1&token=0xDef&page=0&limit=500')
      .set('x-api-key', 'test-api-key')
      .expect(200)

    expect(mockFindAndCount).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          address: '0xabc',
          chainId: 1,
          token: '0xdef',
        },
        take: 100,
        skip: 0,
      })
    )
  })

  it('should 400 for POST /submit when body is invalid', async () => {
    const res = await request(app)
      .post('/submit')
      .set('x-api-key', 'test-api-key')
      .set('Content-Type', 'application/json')
      .send({})
      .expect(400)
    expect(res.body).toBeDefined()
  })

  it('should 200 and insert for POST /submit with full permitData and verify path', async () => {
    const res = await request(app)
      .post('/submit')
      .set('x-api-key', 'test-api-key')
      .set('Content-Type', 'application/json')
      .send({
        signature: '0x' + 'dd'.repeat(65),
        permitData: {
          details: {
            token: '0x2222222222222222222222222222222222222222',
            amount: '1000000',
            expiration: '9999999999',
            nonce: '1',
          },
          spender: '0x000000000022D473030F116dDEE9F6B43aC78BA3',
          sigDeadline: '9999999999',
          chainId: 1,
        },
        from: '0x1111111111111111111111111111111111111111',
        chainId: 1,
      })
      .expect(200)

    expect(res.body).toEqual({ ok: true })
    expect(mockExecute).toHaveBeenCalled()
    expect(mockCreateQueryBuilder).toHaveBeenCalled()
  })

  /**
   * 回归：POST /submit 必须调用 `.updateEntity(false)`。
   * 不带这一步会在无 RETURNING 的驱动（dev SQLite）上 500：
   * `Cannot update entity because entity id is not set in the entity.`
   * 直接断言链尾调用，防止后续 refactor 误删。
   */
  it('should call `.updateEntity(false)` to disable post-insert entity hydration (dev SQLite regression)', async () => {
    const updateEntitySpy = jest.fn().mockReturnValue({ execute: mockExecute })
    const orIgnoreSpy = jest.fn().mockReturnValue({ updateEntity: updateEntitySpy })
    mockCreateQueryBuilder.mockImplementation(() => ({
      insert: jest.fn().mockReturnValue({
        into: jest.fn().mockReturnValue({
          values: jest.fn().mockReturnValue({
            orIgnore: orIgnoreSpy,
          }),
        }),
      }),
    }) as unknown as ReturnType<Repository<PermitSigEntity>['createQueryBuilder']>)

    await request(app)
      .post('/submit')
      .set('x-api-key', 'test-api-key')
      .set('Content-Type', 'application/json')
      .send({
        signature: '0x' + 'ee'.repeat(65),
        permitData: {
          details: {
            token: '0x3333333333333333333333333333333333333333',
            amount: '500',
            expiration: '9999999999',
            nonce: '2',
          },
          spender: '0x000000000022D473030F116dDEE9F6B43aC78BA3',
          sigDeadline: '9999999999',
          chainId: 1,
        },
        from: '0x1111111111111111111111111111111111111111',
        chainId: 1,
      })
      .expect(200)

    expect(orIgnoreSpy).toHaveBeenCalledTimes(1)
    expect(updateEntitySpy).toHaveBeenCalledTimes(1)
    expect(updateEntitySpy).toHaveBeenCalledWith(false)
  })

  it('should overwrite the unsubmitted stored signature when re-signed with the same unique key', async () => {
    mockUpdate.mockResolvedValue(updateResult(1))
    const resignedPermit = {
      details: {
        token: '0x1C7D4B196CB0C7B01D743FBC6116A902379C7238',
        amount: '1461501637330902918203684832716283019655932542975',
        expiration: '1794149938',
        nonce: '0',
      },
      spender: '0x2F2A702C6CFFFB20262CE82F6CBB6DEEE95CFA38',
      sigDeadline: '1791559738',
      chainId: 11155111,
    }

    const res = await request(app)
      .post('/submit')
      .set('x-api-key', 'test-api-key')
      .set('Content-Type', 'application/json')
      .send({
        signature: '0x' + 'ab'.repeat(65),
        permitData: resignedPermit,
        from: '0xEADAC9747F55E73D195DAA2B76204B2967E7FE34',
        chainId: 11155111,
      })
      .expect(200)

    expect(res.body).toEqual({ ok: true })
    expect(mockUpdate).toHaveBeenCalledTimes(1)
    expect(mockUpdate).toHaveBeenCalledWith(
      {
        address: '0xeadac9747f55e73d195daa2b76204b2967e7fe34',
        chainId: 11155111,
        token: '0x1c7d4b196cb0c7b01d743fbc6116a902379c7238',
        spender: '0x2f2a702c6cfffb20262ce82f6cbb6deee95cfa38',
        nonce: '0',
        status: 'signed',
        txHash: IsNull(),
        sigDeadline: LessThan(1791559738),
      },
      {
        signature: '0x' + 'ab'.repeat(65),
        amount: '1461501637330902918203684832716283019655932542975',
        expiration: 1794149938,
        sigDeadline: 1791559738,
        rawMessage: JSON.stringify(resignedPermit),
      }
    )
    expect(mockFindOne).not.toHaveBeenCalled()
  })

  it('should not attempt overwrite for legacy permitData without spender', async () => {
    env.PERMIT2_SKIP_SIGNATURE_VERIFICATION = 'true'
    await request(app)
      .post('/submit')
      .set('x-api-key', 'test-api-key')
      .set('Content-Type', 'application/json')
      .send({
        signature: '0xsig',
        permitData: { token: '0x2222222222222222222222222222222222222222', nonce: 1 },
        from: '0x1111111111111111111111111111111111111111',
        chainId: 1,
      })
      .expect(200)
    expect(mockUpdate).not.toHaveBeenCalled()
    expect(mockExecute).toHaveBeenCalled()
  })

  it('should 200 for legacy permitData when PERMIT2_SKIP_SIGNATURE_VERIFICATION=true', async () => {
    env.PERMIT2_SKIP_SIGNATURE_VERIFICATION = 'true'
    const res = await request(app)
      .post('/submit')
      .set('x-api-key', 'test-api-key')
      .set('Content-Type', 'application/json')
      .send({
        signature: '0xsig',
        permitData: { token: '0x2222222222222222222222222222222222222222', nonce: 1 },
        from: '0x1111111111111111111111111111111111111111',
        chainId: 1,
      })
      .expect(200)
    expect(res.body).toEqual({ ok: true })
  })

  it('should 400 for GET /status when required query params are missing', async () => {
    const res = await request(app).get('/status?address=0xabc').expect(400)
    expect(res.body.error).toBe('Missing required params')
  })

  it('should 400 for GET /status when chainId is invalid', async () => {
    const res = await request(app)
      .get('/status?address=0xabc&chainId=NaN&token=0xtoken')
      .expect(400)
    expect(res.body.error).toBe('Invalid chainId')
  })

  it('should return hasStoredPermitSig false when PERMIT2_ALWAYS_SIGN is true', async () => {
    env.PERMIT2_ALWAYS_SIGN = 'true'
    const res = await request(app)
      .get('/status?address=0xabc&chainId=1&token=0xtoken')
      .expect(200)
    expect(res.body).toEqual({ hasStoredPermitSig: false, hasPermit: false, nonce: '0' })
    expect(mockFindOne).not.toHaveBeenCalled()
  })

  it('should return hasStoredPermitSig true from DB when a row exists', async () => {
    mockFindOne.mockResolvedValue(permitSigRowForStatusQuery({ nonce: '7' }))
    const res = await request(app)
      .get('/status?address=0xAbC&chainId=1&token=0xDeF')
      .expect(200)
    expect(res.body).toEqual({ hasStoredPermitSig: true, hasPermit: true, nonce: '7' })
    expect(mockFindOne).toHaveBeenCalled()
    const where = mockFindOne.mock.calls[0]?.[0]?.where as {
      address?: string
      token?: string
      spender?: string
    }
    expect(where?.address).toBe('0xabc')
    expect(where?.token).toBe('0xdef')
    expect(typeof where?.spender).toBe('string')
    expect(where?.spender?.length).toBeGreaterThan(0)
  })

  it('should scope status lookup by explicit Universal Router allowance address', async () => {
    mockFindOne.mockResolvedValue(null)
    setRpcProviderOverride(1, null)
    const universalRouterSpender = getPermit2AllowanceSpenderAddress(1)
    await request(app)
      .get(`/status?address=0xabc&chainId=1&token=0xtoken&spender=${universalRouterSpender}`)
      .expect(200)
    const where = mockFindOne.mock.calls[0]?.[0]?.where as { spender?: string }
    expect(where?.spender).toBe(universalRouterSpender.toLowerCase())
  })

  it('should use nonce 0 when DB row has null nonce', async () => {
    mockFindOne.mockResolvedValue(permitSigRowForStatusQuery({ nonce: null }))
    const res = await request(app)
      .get('/status?address=0xabc&chainId=1&token=0xtoken')
      .expect(200)
    expect(res.body).toEqual({ hasStoredPermitSig: true, hasPermit: true, nonce: '0' })
  })

  it('should not count a stored signature past its sigDeadline and fall back to on-chain nonce', async () => {
    mockFindOne.mockResolvedValue(permitSigRowForStatusQuery({ nonce: '0', sigDeadline: 1_000_000_000 }))
    setRpcProviderOverride(1, {})

    const res = await request(app)
      .get('/status?address=0x1111111111111111111111111111111111111111&chainId=1&token=0x2222222222222222222222222222222222222222')
      .expect(200)

    expect(res.body).toEqual({ hasStoredPermitSig: false, hasPermit: false, nonce: '99' })
  })

  it('should count a stored signature whose sigDeadline is still in the future', async () => {
    mockFindOne.mockResolvedValue(permitSigRowForStatusQuery({ nonce: '3', sigDeadline: 9_999_999_999 }))
    const res = await request(app)
      .get('/status?address=0xabc&chainId=1&token=0xtoken')
      .expect(200)
    expect(res.body).toEqual({ hasStoredPermitSig: true, hasPermit: true, nonce: '3' })
  })

  it('should return safe fallback when no DB row and RPC provider is unavailable', async () => {
    mockFindOne.mockResolvedValue(null)
    setRpcProviderOverride(1, null)
    const res = await request(app)
      .get('/status?address=0xabc&chainId=1&token=0xtoken')
      .expect(200)
    expect(res.body).toEqual({ hasStoredPermitSig: false, hasPermit: false, nonce: '0' })
  })

  it('should fall back to on-chain nonce when no DB row and provider exists', async () => {
    mockFindOne.mockResolvedValue(null)
    setRpcProviderOverride(1, {})

    const res = await request(app)
      .get('/status?address=0x1111111111111111111111111111111111111111&chainId=1&token=0x2222222222222222222222222222222222222222')
      .expect(200)

    expect(res.body).toEqual({ hasStoredPermitSig: false, hasPermit: false, nonce: '99' })
    expect(mockPermit2ContractCtor.mock.calls.length).toBeGreaterThan(0)
  })
})
