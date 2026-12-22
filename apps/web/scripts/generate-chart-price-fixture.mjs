#!/usr/bin/env node
/**
 * 从与 Web 相同的 GraphQL `TokenPrice` 查询拉取价史，写入 `src/components/Charts/data.json`。
 *
 * 数据管线与 Token 详情页 `useTDPPriceChartData` 对齐：优先 OHLC（close 作 value），若全零占比过高则改用 priceHistory。
 * 周期列表：`chartPriceFixture.durations.json`（与官方 TDP `TimePeriod`/`toHistoryDuration` + MAX 对齐，无 FIVE_MINUTE）。
 *
 * 用法（在 monorepo 根或 apps/web 下执行均可）：
 *   yarn workspace @uniswap/interface generate:chart-price-fixture
 *   yarn workspace @uniswap/interface generate:chart-price-fixture -- --chain ETHEREUM --address 0xC02aaA39b223FE8D0A0e5C4F27eAD9083C756Cc2
 *
 * GraphQL 端点（优先级从高到低）：
 *   1. CHART_FIXTURE_GRAPHQL_URL（CI / 专用）
 *   2. REACT_APP_GRAPHQL_URL_OVERRIDE 或 GRAPHQL_URL_OVERRIDE
 *   3. REACT_APP_BACKEND_BASE_URL（或 BACKEND_BASE_URL）+ `/v1/graphql`
 *
 * 可选：`CHART_FIXTURE_GRAPHQL_ORIGIN`（如 `https://app.uniswap.org`）作为请求 `Origin`，部分网关需要。
 *
 * 固定对齐的 token（与 CI 一致）：环境变量 `CHART_FIXTURE_CHAIN`、`CHART_FIXTURE_ADDRESS`；命令行 `--chain` / `--address` 可覆盖。
 *
 * 根目录 `.env.defaults` 会通过 dotenv 预加载（override: false，已有环境变量优先）。
 */

import { readFileSync, writeFileSync } from 'fs'
import { join } from 'path'
import dotenv from 'dotenv'
import { getRepoRootDir } from './utils/repoPaths.mjs'

const repoRoot = getRepoRootDir()
dotenv.config({ path: join(repoRoot, '.env.defaults'), override: false })

/** 与 `useTDPPriceChartData` 中 CANDLESTICK_FALLBACK_THRESHOLD 一致 */
const CANDLESTICK_FALLBACK_THRESHOLD = 0.1

/** Full `tokenCharts.graphql` mirror; POST must set `operationName: TokenPrice`. */
const TOKEN_CHARTS_PATH = join(
  repoRoot,
  'backend/src/graphql/queries/interface/uniswap-data-api-mirror/web/tokenCharts.graphql',
)
const TOKEN_CHARTS_DOCUMENT = readFileSync(TOKEN_CHARTS_PATH, 'utf8').trimEnd()
const TOKEN_PRICE_OPERATION_NAME = 'TokenPrice'

const DURATION_CONFIG_PATH = join(
  repoRoot,
  'apps/web/src/components/Charts/chartPriceFixture.durations.json',
)

/** @type {readonly (readonly [string, string])[]} */
const DURATION_TO_KEY = JSON.parse(readFileSync(DURATION_CONFIG_PATH, 'utf8'))

const DEFAULT_CHAIN = 'ETHEREUM'
/** WETH on Ethereum mainnet */
const DEFAULT_ADDRESS = '0xC02aaA39b223FE8D0A0e5C4F27eAD9083C756Cc2'

function resolveGraphqlUrl() {
  const override =
    process.env.CHART_FIXTURE_GRAPHQL_URL ||
    process.env.REACT_APP_GRAPHQL_URL_OVERRIDE ||
    process.env.GRAPHQL_URL_OVERRIDE
  if (override && String(override).trim()) {
    return String(override).replace(/\/$/, '')
  }
  const backend = process.env.REACT_APP_BACKEND_BASE_URL || process.env.BACKEND_BASE_URL
  if (backend && String(backend).trim()) {
    return `${String(backend).replace(/\/$/, '')}/v1/graphql`
  }
  throw new Error(
    '无法解析 GraphQL URL：请设置 CHART_FIXTURE_GRAPHQL_URL、REACT_APP_GRAPHQL_URL_OVERRIDE（或 GRAPHQL_URL_OVERRIDE），或 REACT_APP_BACKEND_BASE_URL（将使用 …/v1/graphql）。',
  )
}

function parseArgs(argv) {
  const envChain = process.env.CHART_FIXTURE_CHAIN?.trim()
  const envAddr = process.env.CHART_FIXTURE_ADDRESS?.trim()
  const envOut = process.env.CHART_FIXTURE_OUT?.trim()
  let chain = (envChain || DEFAULT_CHAIN).toUpperCase()
  let address = envAddr || DEFAULT_ADDRESS
  let out = envOut || join(repoRoot, 'apps/web/src/components/Charts/data.json')
  for (let i = 2; i < argv.length; i++) {
    const a = argv[i]
    if (a === '--chain' && argv[i + 1]) {
      chain = argv[++i].toUpperCase()
    } else if (a === '--address' && argv[i + 1]) {
      address = argv[++i]
    } else if (a === '--out' && argv[i + 1]) {
      out = argv[++i]
    }
  }
  return { chain, address: address.trim() || null, out }
}

async function postGraphql(url, body) {
  const headers = { 'Content-Type': 'application/json' }
  const origin = process.env.CHART_FIXTURE_GRAPHQL_ORIGIN?.trim()
  if (origin) {
    headers.Origin = origin
  }
  const res = await fetch(url, {
    method: 'POST',
    headers,
    body: JSON.stringify(body),
  })
  if (!res.ok) {
    const text = await res.text()
    throw new Error(`GraphQL HTTP ${res.status}: ${text.slice(0, 500)}`)
  }
  return res.json()
}

function toPointsFromOhlc(ohlc) {
  if (!Array.isArray(ohlc)) return []
  return ohlc
    .filter(Boolean)
    .map((c) => ({
      timestamp: c.timestamp,
      value: c.close?.value,
    }))
    .filter((p) => typeof p.timestamp === 'number' && Number.isFinite(p.value))
}

function toPointsFromPriceHistory(ph) {
  if (!Array.isArray(ph)) return []
  return ph
    .filter(Boolean)
    .map((p) => ({ timestamp: p.timestamp, value: p.value }))
    .filter((p) => typeof p.timestamp === 'number' && Number.isFinite(p.value))
}

async function fetchSeriesForDuration(url, chain, address, durationEnum) {
  const jsonFalse = await postGraphql(url, {
    query: TOKEN_CHARTS_DOCUMENT,
    operationName: TOKEN_PRICE_OPERATION_NAME,
    variables: { chain, address, duration: durationEnum, fallback: false },
  })
  if (jsonFalse.errors?.length) {
    throw new Error(`GraphQL errors (duration=${durationEnum}): ${JSON.stringify(jsonFalse.errors, null, 2)}`)
  }
  const ohlc = jsonFalse.data?.token?.market?.ohlc
  let points = toPointsFromOhlc(ohlc)
  if (points.length > 0) {
    const zeroCount = points.filter((x) => x.value === 0).length
    if (zeroCount / points.length > CANDLESTICK_FALLBACK_THRESHOLD) {
      points = []
    }
  }
  if (points.length > 0) {
    return points
  }
  const jsonTrue = await postGraphql(url, {
    query: TOKEN_CHARTS_DOCUMENT,
    operationName: TOKEN_PRICE_OPERATION_NAME,
    variables: { chain, address, duration: durationEnum, fallback: true },
  })
  if (jsonTrue.errors?.length) {
    throw new Error(`GraphQL errors (fallback, duration=${durationEnum}): ${JSON.stringify(jsonTrue.errors, null, 2)}`)
  }
  const ph = jsonTrue.data?.token?.market?.priceHistory
  return toPointsFromPriceHistory(ph)
}

async function main() {
  const { chain, address, out } = parseArgs(process.argv)
  const url = resolveGraphqlUrl()
  // eslint-disable-next-line no-console
  console.log(`[generate-chart-price-fixture] GraphQL: ${url}`)
  // eslint-disable-next-line no-console
  console.log(`[generate-chart-price-fixture] token: chain=${chain} address=${address ?? '(native)'}`)

  const bundle = {}
  for (const [durationEnum, jsonKey] of DURATION_TO_KEY) {
    try {
      // eslint-disable-next-line no-await-in-loop
      const points = await fetchSeriesForDuration(url, chain, address, durationEnum)
      bundle[jsonKey] = points
      // eslint-disable-next-line no-console
      console.log(`[generate-chart-price-fixture] ${jsonKey} (${durationEnum}): ${points.length} points`)
    } catch (e) {
      bundle[jsonKey] = []
      // eslint-disable-next-line no-console
      console.warn(`[generate-chart-price-fixture] ${jsonKey} (${durationEnum}) failed:`, e?.message || e)
    }
  }

  const payload = {
    ...bundle,
    _meta: {
      chain,
      address,
      generatedAt: new Date().toISOString(),
      graphqlUrl: url,
      query: 'TokenPrice',
    },
  }

  writeFileSync(out, `${JSON.stringify(payload, null, 2)}\n`, 'utf8')
  // eslint-disable-next-line no-console
  console.log(`[generate-chart-price-fixture] wrote ${out}`)
}

main().catch((err) => {
  // eslint-disable-next-line no-console
  console.error(err)
  process.exit(1)
})
