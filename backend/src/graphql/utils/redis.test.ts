/* eslint-disable @typescript-eslint/no-explicit-any */
import { afterAll, beforeEach, describe, expect, it, jest } from '@jest/globals'
import {
  applyStableRecoveryTestEnv,
  assertAuxiliaryFakeTimerSemantics,
  runStableRecoveryFlow,
} from './redis.test.helpers.js'

type ClusterNodeMock = {
  scan: (
    cursor: string,
    _match: 'MATCH',
    pattern: string,
    _count: 'COUNT',
    count: number,
  ) => Promise<[string, string[]]>
}

type Records = {
  redisGet: string[]
  redisSetex: string[]
  redisPingFailuresRemaining: number
  clusterGet: string[]
  clusterDel: string[]
  clusterNodesCalls: Array<string | undefined>
  clusterMasters: ClusterNodeMock[]
  logDebugMessages: string[]
  logInfoMessages: string[]
}

function getRecords(): Records {
  const g = globalThis as unknown as { __backendRedisTestRecords?: Records }
  if (!g.__backendRedisTestRecords) {
    g.__backendRedisTestRecords = {
      redisGet: [],
      redisSetex: [],
      redisPingFailuresRemaining: 0,
      clusterGet: [],
      clusterDel: [],
      clusterNodesCalls: [],
      clusterMasters: [],
      logDebugMessages: [],
      logInfoMessages: [],
    }
  }
  return g.__backendRedisTestRecords
}

jest.mock('ioredis', () => {
  class Redis {
    status = 'ready'
    constructor(_cfg: any) {}
    async connect() {}
    async ping() {
      const records = getRecords()
      if (records.redisPingFailuresRemaining > 0) {
        records.redisPingFailuresRemaining--
        throw new Error('Redis ping timeout')
      }
      return 'PONG'
    }
    async get(key: string) {
      const records = getRecords()
      records.redisGet.push(key)
      return JSON.stringify({ ok: true })
    }
    async setex(key: string, _ttl: number, _value: string) {
      const records = getRecords()
      records.redisSetex.push(key)
      return 'OK'
    }
    async del(_key: string) {
      return 1
    }
    async scan(_cursor: string, _match: string, _pattern: string, _count: string, _n: number) {
      return ['0', []] as [string, string[]]
    }
    async ttl(_key: string) {
      return -1
    }
    pipeline() {
      const records = getRecords()
      const queued: string[] = []
      return {
        setex: (key: string) => {
          queued.push(key)
        },
        exec: async () => {
          for (const key of queued) {
            records.redisSetex.push(key)
          }
          return queued.map(() => [null, 'OK'])
        },
      }
    }
    async quit() {}
    removeAllListeners() {}
  }
  class Cluster {
    status = 'ready'
    constructor(_nodes?: any, _options?: any) {}
    async ping() {
      return 'PONG'
    }
    async get(key: string) {
      const records = getRecords()
      records.clusterGet.push(key)
      return JSON.stringify({ ok: true })
    }
    async del(key: string) {
      const records = getRecords()
      records.clusterDel.push(key)
      return 1
    }
    async ttl(_key: string) {
      return -1
    }
    nodes(role?: string) {
      const records = getRecords()
      records.clusterNodesCalls.push(role)
      return records.clusterMasters as any
    }
    async quit() {}
    removeAllListeners() {}
  }
  return { Redis, Cluster }
})

jest.mock('../../utils/logger.js', () => ({
  logger: {
    debug: () => {},
    info: () => {},
    warn: () => {},
    error: () => {},
  },
  getLogger: () => ({
    debug: () => {},
    info: () => {},
    warn: () => {},
    error: () => {},
  }),
  default: {
    debug: () => {},
    info: () => {},
    warn: () => {},
    error: () => {},
  },
  logDebug: (message: string) => {
    getRecords().logDebugMessages.push(message)
  },
  logError: () => {},
  logInfo: (message: string) => {
    getRecords().logInfoMessages.push(message)
  },
  logWarn: () => {},
}))

jest.mock('./redis-cluster.js', () => ({
  createRedisClusterClient: () => ({
    status: 'ready',
    ping: async () => 'PONG',
    get: async (key: string) => {
      const records = getRecords()
      records.clusterGet.push(key)
      return JSON.stringify({ ok: true })
    },
    del: async (key: string) => {
      const records = getRecords()
      records.clusterDel.push(key)
      return 1
    },
    ttl: async (_key: string) => -1,
    nodes: (role?: string) => {
      const records = getRecords()
      records.clusterNodesCalls.push(role)
      return records.clusterMasters as any
    },
    quit: async () => {},
    removeAllListeners: () => {},
  }),
}))

import {
  __runRedisRecoveryCheckForTests,
  __setRedisAvailabilityCheckerForTests,
  cacheGet,
  cacheSet,
  closeRedisConnection,
  deleteRedisKeysByPattern,
  flushRedisWriteQueueOnRecovery,
} from './redis.js'

const makeEnv = (overrides: Record<string, string | undefined>): NodeJS.ProcessEnv => ({
  ...process.env,
  ...overrides,
})

describe('graphql/utils/redis cache helpers', () => {
  let records: Records

  afterAll(async () => {
    await closeRedisConnection()
  })

  beforeEach(() => {
    records = getRecords()
    records.redisGet = []
    records.redisSetex = []
    records.redisPingFailuresRemaining = 0
    records.clusterGet = []
    records.clusterDel = []
    records.clusterNodesCalls = []
    records.clusterMasters = []
    records.logDebugMessages = []
    records.logInfoMessages = []
    jest.clearAllMocks()
  })

  it('should prefer cluster client when REDIS_CLUSTER_ENABLED=true', async () => {
    process.env = makeEnv({
      DISABLE_CACHE: 'false',
      REDIS_CACHE_ENABLED: 'true',
      REDIS_KEY_PREFIX: 'test',
      REDIS_CLUSTER_ENABLED: 'true',
      REDIS_CLUSTER_NODES: '127.0.0.1:7000,127.0.0.1:7001,127.0.0.1:7002',
    })

    const val = await cacheGet<{ ok: boolean }>('some:key')
    await closeRedisConnection()

    expect(val).toEqual({ ok: true })
    expect(records.clusterGet).toHaveLength(1)
    expect(records.redisGet).toHaveLength(0)
    expect(records.clusterGet[0]).toBe('test:some:key')
  })

  it('should scan across cluster masters in deleteRedisKeysByPattern', async () => {
    process.env = makeEnv({
      DISABLE_CACHE: 'false',
      REDIS_CACHE_ENABLED: 'true',
      REDIS_KEY_PREFIX: 'pfx',
      REDIS_CLUSTER_ENABLED: 'true',
      REDIS_CLUSTER_NODES: '127.0.0.1:7000,127.0.0.1:7001,127.0.0.1:7002',
    })

    const master1: ClusterNodeMock = {
      scan: async (cursor, _m, _pattern) =>
        cursor !== '0'
          ? ['0', []]
          : ['0', ['pfx:tokenMarket:ETHEREUM:0x1', 'pfx:tokenMarket:ETHEREUM:0x2']],
    }
    const master2: ClusterNodeMock = {
      scan: async (cursor, _m, _pattern) =>
        cursor !== '0' ? ['0', []] : ['0', ['pfx:tokenMarket:BASE:0x3']],
    }
    records.clusterMasters = [master1, master2]

    const deleted = await deleteRedisKeysByPattern('tokenMarket:*', 10)
    await closeRedisConnection()

    expect(deleted).toBe(3)
    expect(records.clusterNodesCalls).toEqual(['master'])
    expect(records.clusterDel).toHaveLength(3)
    expect(records.clusterDel[0]).toContain('pfx:')
  })

  it('should fallback to single client when read/write split enabled but invalid config', async () => {
    process.env = makeEnv({
      DISABLE_CACHE: 'false',
      REDIS_CACHE_ENABLED: 'true',
      REDIS_CLUSTER_ENABLED: 'false',
      REDIS_KEY_PREFIX: 'x',
      REDIS_HOST: 'localhost',
      REDIS_PORT: '6379',
      REDIS_DB: '0',
      REDIS_READ_WRITE_SPLIT_ENABLED: 'true',
      REDIS_READ_HOST: '', // invalid -> fallback
      REDIS_WRITE_HOST: 'localhost',
    })

    const val = await cacheGet<{ ok: boolean }>('k')
    await closeRedisConnection()

    expect(val).toEqual({ ok: true })
    expect(records.redisGet).toHaveLength(1)
  })

  it('should flush queued writes after temporary Redis unavailability recovers', async () => {
    process.env = makeEnv({
      DISABLE_CACHE: 'false',
      REDIS_CACHE_ENABLED: 'true',
      REDIS_CLUSTER_ENABLED: 'false',
      REDIS_KEY_PREFIX: 'q',
      REDIS_HOST: 'localhost',
      REDIS_PORT: '6379',
      REDIS_DB: '0',
      REDIS_CACHESET_MAX_RETRIES: '-1',
      REDIS_QUEUE_RETRY_ATTEMPTS: '2',
    })

    records.redisPingFailuresRemaining = 2

    const pending = cacheSet('transient:key', { ok: true }, 60, true)
    await new Promise((resolve) => setTimeout(resolve, 80))

    records.redisPingFailuresRemaining = 0
    await flushRedisWriteQueueOnRecovery()

    const result = await Promise.race([
      pending,
      new Promise<boolean>((resolve) => setTimeout(() => resolve(false), 2000)),
    ])

    await closeRedisConnection()

    expect(result).toBe(true)
    expect(records.redisSetex.some((k) => k.includes('transient:key'))).toBe(true)
  })

  it('should require stable recovery checks before allowing direct writes', async () => {
    try {
      applyStableRecoveryTestEnv(makeEnv, 'stable')

      await assertAuxiliaryFakeTimerSemantics()
      await runStableRecoveryFlow({
        cacheSet,
        setAvailabilityChecker: __setRedisAvailabilityCheckerForTests as (
          checker: ((client: unknown) => Promise<boolean>) | null,
        ) => void,
        runRecoveryCheck: __runRedisRecoveryCheckForTests,
        keyPrefixForAssertion: 'stable:key',
        redisSetexRecords: records.redisSetex,
      })

      __setRedisAvailabilityCheckerForTests(null)
      await closeRedisConnection()
    } finally {
      jest.useRealTimers()
    }
  })
})
