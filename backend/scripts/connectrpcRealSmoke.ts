/**
 * 真实运行时烟雾：Express + registerConnectRpcEndpoints + 生产 connectrpcService，
 * POST ExploreStats / ProtocolStats，校验 HTTP 200 与关键 JSON 字段（不校验数值）。
 *
 * 与 Jest 解耦：避免 @uniswap/client-explore 等纯 ESM protobuf 在 Jest 下无法转译 .js 的问题。
 *
 * 运行（在 backend 目录）：
 *   yarn test:connectrpc-real-integration
 *   或 yarn tsx scripts/connectrpcRealSmoke.ts
 *
 * 跳过：CONNECTRPC_REAL_SMOKE=0 或 SKIP_CONNECTRPC_REAL_INTEGRATION=1
 */
import dotenv from 'dotenv'
import path from 'path'
import express from 'express'
import type { Server } from 'node:http'
import { getRepoRootDir } from '../src/utils/runtimePaths.js'

const REPO_ROOT = getRepoRootDir()
dotenv.config({ path: path.join(REPO_ROOT, '.env.defaults'), override: false })

const SKIP =
  process.env.CONNECTRPC_REAL_SMOKE === '0' ||
  process.env.SKIP_CONNECTRPC_REAL_INTEGRATION === '1' ||
  process.env.SKIP_CONNECTRPC_REAL_INTEGRATION === 'true'

const REQUEST_MS = 180_000

function assert(cond: unknown, msg: string): asserts cond {
  if (!cond) {
    console.error(msg)
    process.exit(1)
  }
}

async function main(): Promise<void> {
  if (SKIP) {
    console.log('connectrpcRealSmoke: skipped (CONNECTRPC_REAL_SMOKE=0 or SKIP_CONNECTRPC_REAL_INTEGRATION)')
    return
  }

  const { registerConnectRpcEndpoints } = await import('../src/routes/connectrpc/index.js')

  const app = express()
  app.use(express.json())
  await registerConnectRpcEndpoints(app)

  const server: Server = await new Promise((resolve, reject) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s))
    s.on('error', reject)
  })

  const addr = server.address()
  assert(addr && typeof addr === 'object', 'listen failed')
  const port = addr.port
  const base = `http://127.0.0.1:${port}`

  const ac = new AbortController()
  const t = setTimeout(() => ac.abort(), REQUEST_MS)

  try {
    const r1 = await fetch(`${base}/v2/uniswap.explore.v1.ExploreStatsService/ExploreStats`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ chainId: '1', poolLimit: 4, tokenLimit: 4 }),
      signal: ac.signal,
    })
    const r1Text = await r1.text()
    assert(r1.status === 200, `ExploreStats expected 200, got ${r1.status}: ${r1Text.slice(0, 500)}`)
    const j1 = JSON.parse(r1Text) as Record<string, unknown>
    const stats = j1.stats as Record<string, unknown> | undefined
    assert(stats, 'ExploreStats: missing stats')
    assert(Array.isArray(stats.poolStats), 'ExploreStats: poolStats')
    assert(Array.isArray(stats.poolStatsV2), 'ExploreStats: poolStatsV2')
    assert(Array.isArray(stats.poolStatsV3), 'ExploreStats: poolStatsV3')
    assert(Array.isArray(stats.poolStatsV4), 'ExploreStats: poolStatsV4')
    assert(Array.isArray(stats.tokenStats), 'ExploreStats: tokenStats')
    assert(stats.dailyProtocolTvl != null, 'ExploreStats: dailyProtocolTvl')
    assert(stats.historicalProtocolVolume != null, 'ExploreStats: historicalProtocolVolume')
    assert(stats.topTokens != null && typeof stats.topTokens === 'object', 'ExploreStats: topTokens')
    const top = stats.topTokens as Record<string, unknown>
    for (const k of ['hourly', 'daily', 'weekly', 'monthly', 'yearly']) {
      assert(Array.isArray(top[k]), `ExploreStats: topTokens.${k}`)
    }
    assert(Array.isArray(stats.transactionStats), 'ExploreStats: transactionStats')
    const ts0 = (stats.tokenStats as unknown[])[0] as Record<string, unknown> | undefined
    if (ts0) {
      assert(typeof ts0.chainName === 'string' && ts0.chainName.length > 0, 'ExploreStats: tokenStats[0].chainName')
    }

    const r2 = await fetch(`${base}/v2/uniswap.explore.v1.ExploreStatsService/ProtocolStats`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ chainId: '1' }),
      signal: ac.signal,
    })
    const r2Text = await r2.text()
    assert(r2.status === 200, `ProtocolStats expected 200, got ${r2.status}: ${r2Text.slice(0, 500)}`)
    const j2 = JSON.parse(r2Text) as Record<string, unknown>
    assert(j2.dailyProtocolTvl != null, 'ProtocolStats: dailyProtocolTvl')
    assert(j2.historicalProtocolVolume != null, 'ProtocolStats: historicalProtocolVolume')
    assert(j2.chainId != null, 'ProtocolStats: chainId')
    assert(['string', 'number'].includes(typeof j2.chainId), 'ProtocolStats: chainId type')
    assert(typeof j2.chainName === 'string' && j2.chainName.length > 0, 'ProtocolStats: chainName')

  } finally {
    clearTimeout(t)
    try {
      server.closeAllConnections?.()
      server.close()
    } catch {
      // ignore
    }
  }
}

main()
  .then(() => {
    console.log('connectrpcRealSmoke: OK (ExploreStats + ProtocolStats)')
    process.exit(0)
  })
  .catch((e) => {
    console.error(e)
    process.exit(1)
  })
