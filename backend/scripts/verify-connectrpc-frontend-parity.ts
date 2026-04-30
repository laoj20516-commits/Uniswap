/**
 * 对本地已启动的 backend 发起真实 ConnectRPC HTTP 请求，校验响应 JSON 与
 * `packages/uniswap/src/data/rest`（Connect + protobuf JSON 映射）消费约定一致。
 *
 * 与 `packages/uniswap/src/data/rest/base.ts` 中 `getConnectRpcBaseUrl()` 的关系：
 * - 浏览器里 Unary 请求的完整 URL ≈ `getConnectRpcBaseUrl()` + Connect 生成的路径；本地常见为
 *   `http://localhost:3000/v2/...`（webpack-dev-server `setupProxy` 转到后端）或直连后端 `http://127.0.0.1:4000/v2/...`。
 * - 本脚本每条 path 均以 `/v2/` 开头，因此 **BASE 应为「不含 /v2 的 origin」**：`http://localhost:3000` 或 `http://127.0.0.1:4000`。
 * - 若你在 `config.apiBaseUrlV2Override` 里配置了**绝对 URL**（与前端一致），可设 `CONNECT_RPC_BASE` 为该值去掉末尾 `/`
 *   （且须与 path 拼接后不重复 `/v2`；默认 override 多为相对 `/api/v2` 时，请手写完整 `CONNECT_RPC_BASE`）。
 *
 * ProxyResponse 字段与 `conversionTracking/api/api_pb.ts` 中 proto JSON 一致：status, statusText, body, headers[]。
 *
 * 用法：
 *   # 默认（根目录 `.env.defaults`）：经 CRA `:3000`（须 `yarn web start` + 后端；与浏览器同源，含 setupProxy）
 *   yarn workspace backend verify:connectrpc-frontend-parity
 *   # 只跑后端、不启 web（与 CRA 落地同一路由，但不经过 dev server）
 *   CONNECT_RPC_BASE=http://127.0.0.1:4000 yarn workspace backend verify:connectrpc-frontend-parity
 *   # 仅 ConnectRPC stub（`yarn workspace backend dev:connectrpc-stub`，默认 4002）
 *   CONNECT_RPC_BASE=http://127.0.0.1:4002 yarn workspace backend verify:connectrpc-frontend-parity
 *   # 覆盖 CRA origin（勿混用 localhost 与 127.0.0.1）
 *   VERIFY_CONNECT_RPC_FRONTEND_ORIGIN=http://127.0.0.1:3000 ...
 *   # 显式关闭 CRA、直连后端（等价于设 CONNECT_RPC_BASE）
 *   VERIFY_CONNECT_RPC_USE_FRONTEND_ORIGIN=0 yarn workspace backend verify:connectrpc-frontend-parity
 *
 * 默认从仓库根 `.env.defaults` 注入（与 `scripts/connectrpcRealSmoke.ts` 一致，已有环境变量优先）。
 */
import dotenv from 'dotenv'
import path from 'path'
import { getRepoRootDir } from '../src/utils/runtimePaths.js'

const REPO_ROOT = getRepoRootDir()
dotenv.config({ path: path.join(REPO_ROOT, '.env.defaults'), override: false })

function resolveConnectRpcBase(): string {
  const explicit = process.env.CONNECT_RPC_BASE?.trim()
  if (explicit) {
    return explicit.replace(/\/$/, '')
  }
  const useBackendOnly =
    process.env.VERIFY_CONNECT_RPC_USE_FRONTEND_ORIGIN === '0' ||
    process.env.VERIFY_CONNECT_RPC_USE_FRONTEND_ORIGIN === 'false'
  if (useBackendOnly) {
    return 'http://127.0.0.1:4000'
  }
  // 默认与本地浏览器一致：CRA dev server + setupProxy（未加载 .env.defaults 时亦为 CRA）
  return (process.env.VERIFY_CONNECT_RPC_FRONTEND_ORIGIN || 'http://localhost:3000').replace(/\/$/, '')
}

const BASE = resolveConnectRpcBase()

async function postJson(path: string, body: unknown): Promise<{ status: number; json: unknown }> {
  const url = `${BASE}${path}`
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify(body),
  })
  const text = await res.text()
  let json: unknown
  try {
    json = text ? JSON.parse(text) : null
  } catch {
    throw new Error(`${path}: expected JSON, got HTTP ${res.status}: ${text.slice(0, 300)}`)
  }
  return { status: res.status, json }
}

/** 避免与 Cypress 全局 `assert` 重名（TS2300）。 */
function check(cond: boolean, msg: string): void {
  if (!cond) {
    throw new Error(msg)
  }
}

/** 与 connectrpc/index 一致：仅当 `chainId` 为 number 时注入 `chainName`。 */
function assertChainNameEnriched(
  obj: Record<string, unknown>,
  label: string,
  nestedKey?: string,
): void {
  const target = nestedKey ? (obj[nestedKey] as Record<string, unknown> | undefined) : obj
  if (!target) {
    return
  }
  if (typeof target.chainId === 'number') {
    check(
      typeof target.chainName === 'string' && target.chainName.length > 0,
      `${label}: chainName when chainId is number`,
    )
  }
}

function assertExploreStatsShape(stats: Record<string, unknown>, label: string): void {
  check(stats != null && typeof stats === 'object', `${label}: stats object`)
  for (const key of ['poolStats', 'poolStatsV2', 'poolStatsV3', 'poolStatsV4', 'tokenStats', 'transactionStats']) {
    check(Array.isArray(stats[key]), `${label}: stats.${key} is array`)
  }
  check(stats.dailyProtocolTvl != null && typeof stats.dailyProtocolTvl === 'object', `${label}: dailyProtocolTvl`)
  check(
    stats.historicalProtocolVolume != null && typeof stats.historicalProtocolVolume === 'object',
    `${label}: historicalProtocolVolume`,
  )
  const topRaw = stats.topTokens
  check(topRaw != null && typeof topRaw === 'object', `${label}: topTokens`)
  const topTokens = topRaw as Record<string, unknown>
  for (const k of ['hourly', 'daily', 'weekly', 'monthly', 'yearly']) {
    check(Array.isArray(topTokens[k]), `${label}: topTokens.${k} is array`)
  }
}

async function main(): Promise<void> {
  console.log(
    `[verify-connectrpc] base (align with uniswap/src/data/rest/base.ts + path /v2/...) = ${BASE}`,
  )

  // --- ExploreStats（exploreStats.ts / useQuery）---
  {
    const { status, json } = await postJson('/v2/uniswap.explore.v1.ExploreStatsService/ExploreStats', {
      chainId: '1',
      poolLimit: 4,
      tokenLimit: 4,
    })
    check(status === 200, `ExploreStats: HTTP ${status} body=${JSON.stringify(json).slice(0, 200)}`)
    const body = json as Record<string, unknown>
    assertExploreStatsShape(body.stats as Record<string, unknown>, 'ExploreStats')
    const tokenStats = (body.stats as Record<string, unknown>).tokenStats as unknown[]
    if (tokenStats.length > 0) {
      const t0 = tokenStats[0] as Record<string, unknown>
      check(typeof t0.chainName === 'string' && t0.chainName.length > 0, 'ExploreStats: tokenStats[0].chainName')
    }
    console.log('OK ExploreStats')
  }

  // --- ProtocolStats ---
  {
    const { status, json } = await postJson('/v2/uniswap.explore.v1.ExploreStatsService/ProtocolStats', {
      chainId: '1',
    })
    check(status === 200, `ProtocolStats: HTTP ${status}`)
    const body = json as Record<string, unknown>
    check(body.dailyProtocolTvl != null, 'ProtocolStats: dailyProtocolTvl')
    check(body.historicalProtocolVolume != null, 'ProtocolStats: historicalProtocolVolume')
    check(body.chainId != null, 'ProtocolStats: chainId')
    check(typeof body.chainName === 'string' && body.chainName.length > 0, 'ProtocolStats: chainName')
    console.log('OK ProtocolStats')
  }

  // --- TokenRankings ---
  {
    const { status, json } = await postJson('/v2/uniswap.explore.v1.ExploreStatsService/TokenRankings', {
      chainId: 'ALL_NETWORKS',
      limit: 5,
    })
    check(status === 200, `TokenRankings: HTTP ${status}`)
    const body = json as Record<string, unknown>
    check(body.tokenRankings != null && typeof body.tokenRankings === 'object', 'TokenRankings: tokenRankings')
    console.log('OK TokenRankings')
  }

  // --- SearchTokens ---
  {
    const { status, json } = await postJson('/v2/search.v1.SearchService/SearchTokens', { query: 'eth' })
    check(status === 200, `SearchTokens: HTTP ${status}`)
    const body = json as Record<string, unknown>
    check(Array.isArray(body.tokens), 'SearchTokens: tokens[]')
    const tokens = body.tokens as Record<string, unknown>[]
    if (tokens.length > 0) {
      assertChainNameEnriched(tokens[0], 'SearchTokens tokens[0]')
    }
    console.log('OK SearchTokens')
  }

  // --- Pools: GetPair / GetPool / GetRewards / GetPosition / ListPools / ListPositions ---
  {
    const { status, json } = await postJson('/v2/pools.v1.PoolsService/GetPair', {
      chainId: 1,
      pairAddress: '0xB4e16d0168e52d35CaCD2c6185b44281Ec28C9Dc',
    })
    check(status === 200, `GetPair: HTTP ${status}`)
    const body = json as Record<string, unknown>
    check(body.pair != null, 'GetPair: pair')
    assertChainNameEnriched(body, 'GetPair root')
    assertChainNameEnriched(body, 'GetPair pair', 'pair')
    console.log('OK GetPair')
  }

  {
    const { status, json } = await postJson('/v2/pools.v1.PoolsService/GetPool', {
      chainId: 1,
      poolId: '0x8ad599c3A0ff1De082011EFDDc58f1908eb6e6D8',
      protocolVersion: 2,
    })
    check(status === 200, `GetPool: HTTP ${status}`)
    const body = json as Record<string, unknown>
    check(body.pool != null, 'GetPool: pool')
    assertChainNameEnriched(body, 'GetPool root')
    assertChainNameEnriched(body, 'GetPool pool', 'pool')
    console.log('OK GetPool')
  }

  {
    const { status, json } = await postJson('/v2/pools.v1.PoolsService/GetRewards', {
      walletAddress: '0x0000000000000000000000000000000000000001',
      chainIds: [1],
    })
    check(status === 200, `GetRewards: HTTP ${status}`)
    const body = json as Record<string, unknown>
    assertChainNameEnriched(body, 'GetRewards root')
    console.log('OK GetRewards')
  }

  {
    const { status, json } = await postJson('/v2/pools.v1.PoolsService/GetPosition', {
      chainId: 8453,
      tokenId: '1',
      protocolVersion: 'V3',
    })
    check(status === 200, `GetPosition: HTTP ${status}`)
    const body = json as Record<string, unknown>
    // 无仓位时服务端返回空 GetPositionResponse（与 getPositionService 一致）；有 position 时校验 chainName 注入
    if (body.position != null && typeof body.position === 'object') {
      assertChainNameEnriched(body, 'GetPosition position', 'position')
    }
    console.log('OK GetPosition')
  }

  {
    const { status, json } = await postJson('/v2/pools.v1.PoolsService/ListPools', { chainId: 137 })
    check(status === 200, `ListPools: HTTP ${status}`)
    const body = json as Record<string, unknown>
    check(Array.isArray(body.pools), 'ListPools: pools[]')
    const pools = body.pools as Record<string, unknown>[]
    if (pools.length > 0) {
      assertChainNameEnriched(pools[0], 'ListPools pools[0]')
    }
    console.log('OK ListPools')
  }

  {
    const { status, json } = await postJson('/v2/pools.v1.PoolsService/ListPositions', {
      address: '0xd8dA6BF26964aF9D7eEd9e03E53415D37aA96045',
      chainIds: [1],
    })
    check(status === 200, `ListPositions: HTTP ${status}`)
    const body = json as Record<string, unknown>
    check(Array.isArray(body.positions), 'ListPositions: positions[]')
    console.log('OK ListPositions')
  }

  // --- ConversionProxy：与 api_pb.ProxyResponse JSON 映射一致（useConversionProxy / @bufbuild fromJson）---
  {
    const proxyBody = {
      requestType: 'verify-parity',
      identifier: '0x0',
      to: 'https://ads-api.x.com/12/measurement/conversions/ojxcz',
      method: 'POST',
      headers: [{ key: 'content-type', value: 'application/json' }],
      body: JSON.stringify({ conversions: [] }),
    }
    const { status, json } = await postJson('/v2/conversionproxy.v1.ConversionProxyService/Proxy', proxyBody)
    check(status === 200, `ConversionProxy: HTTP ${status} ${JSON.stringify(json).slice(0, 200)}`)
    const pr = json as Record<string, unknown>
    check(typeof pr.status === 'number' && Number.isFinite(pr.status), 'ConversionProxy: ProxyResponse.status number')
    check(typeof pr.statusText === 'string', 'ConversionProxy: ProxyResponse.statusText string')
    check(typeof pr.body === 'string', 'ConversionProxy: ProxyResponse.body string')
    check(Array.isArray(pr.headers), 'ConversionProxy: ProxyResponse.headers array')
    for (const h of pr.headers as unknown[]) {
      check(h != null && typeof h === 'object', 'ConversionProxy: header entry object')
      const he = h as Record<string, unknown>
      check(typeof he.key === 'string', 'ConversionProxy: header.key string')
      check(typeof he.value === 'string', 'ConversionProxy: header.value string')
    }
    console.log('OK ConversionProxy (ProxyResponse JSON shape)', { status: pr.status, statusText: pr.statusText })
  }

  console.log('[verify-connectrpc] All checks passed.')
}

main().catch((e: unknown) => {
  console.error('[verify-connectrpc] FAILED:', e)
  process.exit(1)
})
