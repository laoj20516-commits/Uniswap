/**
 * 锁定：相对路径子图 env（常见于 .env.defaults 与前端代理拼接）不得作为 Node 侧 UNISWAP_V3_SUBGRAPH_URL，应顺延到绝对 URL 回退。
 */
import { afterEach, describe, expect, it, jest } from '@jest/globals'

const KEYS = [
  'NODE_ENV',
  'AWS_API_ENDPOINT',
  'UNISWAP_V3_SUBGRAPH_URL',
  'ETHEREUM_SUBGRAPH_URL',
  'UNISWAP_V2_SUBGRAPH_URL',
  'UNISWAP_V4_SUBGRAPH_URL',
  'PRODUCTION_SUBGRAPH_URL',
  'THEGRAPH_API_KEY',
] as const

const snapshot: Partial<Record<(typeof KEYS)[number], string | undefined>> = {}

function saveEnv(): void {
  for (const k of KEYS) {
    snapshot[k] = process.env[k]
  }
}

function restoreEnv(): void {
  for (const k of KEYS) {
    const v = snapshot[k]
    if (v === undefined) {
      delete process.env[k]
    } else {
      process.env[k] = v
    }
  }
}

describe('getGraphQLConfig subgraph URL resolution', () => {
  afterEach(() => {
    restoreEnv()
  })

  it('NODE_ENV=test: relative AWS_API_ENDPOINT is ignored; uses local graph-node URL', async () => {
    saveEnv()
    jest.resetModules()
    process.env.NODE_ENV = 'test'
    process.env.AWS_API_ENDPOINT = '/subgraphs/name/uniswap/uniswap-v3'
    // 空字符串：pickAbsoluteSubgraphUrl 跳过；且 dotenv（override:false）不会用 .env.defaults 再写入完整 gateway URL
    process.env.UNISWAP_V3_SUBGRAPH_URL = ''
    process.env.ETHEREUM_SUBGRAPH_URL = ''
    const { getGraphQLConfig } = await import('./graphql.js')
    const u = getGraphQLConfig().UNISWAP_V3_SUBGRAPH_URL
    expect(() => new URL(u)).not.toThrow()
    expect(u.startsWith('http://localhost')).toBe(true)
  })

  it('NODE_ENV=production: relative UNISWAP_V3_SUBGRAPH_URL is ignored; uses gateway absolute URL', async () => {
    saveEnv()
    jest.resetModules()
    process.env.NODE_ENV = 'production'
    process.env.UNISWAP_V3_SUBGRAPH_URL = '/subgraphs/name/uniswap/uniswap-v3'
    process.env.AWS_API_ENDPOINT = ''
    process.env.PRODUCTION_SUBGRAPH_URL = ''
    process.env.ETHEREUM_SUBGRAPH_URL = ''
    // 保留占位 key，与典型 .env 一致；URL 形态为 /api/<key>/subgraphs/id/<id>
    process.env.THEGRAPH_API_KEY = 'test-thegraph-key-for-jest'
    const { getGraphQLConfig } = await import('./graphql.js')
    const u = getGraphQLConfig().UNISWAP_V3_SUBGRAPH_URL
    expect(u.startsWith('https://gateway.thegraph.com/api/')).toBe(true)
    expect(u).toContain('/subgraphs/id/')
    expect(() => new URL(u)).not.toThrow()
  })
})
