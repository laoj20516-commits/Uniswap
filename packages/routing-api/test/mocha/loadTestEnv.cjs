// 先加载 monorepo .env.defaults，再加载 packages/routing-api/.env（后者覆盖）
// GraphQL integ：默认 GQL_URL 与 REACT_APP_UNISWAP_BASE_API_URL 对齐；若为 localhost/相对路径则打本地 backend（需先启动 :BACKEND_PORT）。
// 无本地、无 override 时仍回退 interface.gateway；CI 注入 GQL_URL 时本文件不会覆盖。
require('../../scripts/loadRoutingApiEnv.cjs')

function nonempty(v) {
  return v !== undefined && v !== null && String(v).trim() !== ''
}

/**
 * routing-api 测试读 GQL_* / ARCHIVE_* 等；显式值优先来自 packages/routing-api/.env，
 * 未设置时从已加载的 .env.defaults 中 REACT_APP_* / GRAPH_NODE_* 等派生。
 *
 * ARCHIVE_NODE_RPC：已在 .env 或 .env.defaults 中设置则保留；否则按候选列表填充。
 * UNICORN_SECRET：已在 .env 中设置则保留；否则可按 UNICORN_SYNC_AWS 从 AWS 拉取。
 */
const DEFAULT_PUBLIC_GQL = 'https://interface.gateway.uniswap.org/v1/graphql'
const { URL } = require('url')

if (!nonempty(process.env.GQL_URL)) {
  if (nonempty(process.env.GRAPHQL_URL_OVERRIDE)) {
    process.env.GQL_URL = process.env.GRAPHQL_URL_OVERRIDE
  } else if (nonempty(process.env.REACT_APP_UNISWAP_BASE_API_URL)) {
    const u = String(process.env.REACT_APP_UNISWAP_BASE_API_URL).trim()
    const isLocalOrRelative = u.startsWith('/') || /localhost|127\.0\.0\.1/i.test(u)
    if (isLocalOrRelative) {
      // 与 monorepo .env.defaults 一致：走本地 backend GraphQL（需先 yarn workspace backend dev / dev:simple）
      if (u.startsWith('/')) {
        const port = String(process.env.BACKEND_PORT || '4000').trim() || '4000'
        process.env.GQL_URL = `http://127.0.0.1:${port}${u}`
      } else {
        process.env.GQL_URL = u
      }
    } else {
      process.env.GQL_URL = u
    }
  } else {
    process.env.GQL_URL = DEFAULT_PUBLIC_GQL
  }
}

if (!nonempty(process.env.GQL_H_ORGN)) {
  if (nonempty(process.env.REACT_APP_APP_ORIGIN_OVERRIDE)) {
    process.env.GQL_H_ORGN = process.env.REACT_APP_APP_ORIGIN_OVERRIDE
  } else if (nonempty(process.env.PUBLIC_ORIGIN)) {
    process.env.GQL_H_ORGN = process.env.PUBLIC_ORIGIN
  } else {
    const gql = String(process.env.GQL_URL || '')
    if (/127\.0\.0\.1|localhost/i.test(gql)) {
      try {
        const parsed = new URL(gql.includes('://') ? gql : `http://${gql}`)
        process.env.GQL_H_ORGN = `${parsed.protocol}//${parsed.host}`
      } catch {
        process.env.GQL_H_ORGN = 'http://127.0.0.1:4000'
      }
    } else {
      process.env.GQL_H_ORGN = 'https://app.uniswap.org'
    }
  }
}

if (!nonempty(process.env.ARCHIVE_NODE_RPC)) {
  const infuraKey = (process.env.INFURA_KEY || process.env.REACT_APP_INFURA_KEY || '').trim()
  const archiveCandidates = [
    process.env.GRAPH_NODE_MAINNET_RPC_URL,
    process.env.REACT_APP_ALCHEMY_ETHEREUM_RPC,
    process.env.GRAPH_NODE_MAINNET_RPC_FALLBACK,
    process.env.REACT_APP_MAINNET_RPC_URL,
    process.env.REACT_APP_PUBLIC_RPC_URL,
    process.env.REACT_APP_RPC_URL,
    process.env.REACT_APP_INFURA_URL,
    process.env.REACT_APP_RPC_URL_1,
    infuraKey ? `https://mainnet.infura.io/v3/${infuraKey}` : '',
  ]
  for (const c of archiveCandidates) {
    if (nonempty(c)) {
      process.env.ARCHIVE_NODE_RPC = String(c).trim()
      break
    }
  }
}

// Playwright-aligned local Anvil closed loop (apps/web anvil-e2e-ready + pinned-blocks).
require('./localAnvilE2e.cjs').preferLocalAnvilForE2eHardhatSync()

// smart-order-router 的 ID_TO_PROVIDER(MAINNET) 读 JSON_RPC_PROVIDER；integ 里此前只派生 ARCHIVE_NODE_RPC，链上 TokenFeeFetcher 会拿到 undefined URL。
if (!nonempty(process.env.JSON_RPC_PROVIDER) && nonempty(process.env.ARCHIVE_NODE_RPC)) {
  process.env.JSON_RPC_PROVIDER = String(process.env.ARCHIVE_NODE_RPC).trim()
}

if (!nonempty(process.env.UNISWAP_ROUTING_API)) {
  process.env.UNISWAP_ROUTING_API =
    process.env.ROUTING_API_BASE_URL || process.env.VITE_UNISWAP_ROUTING_API || ''
}

if (!nonempty(process.env.UNICORN_SECRET) && process.env.UNICORN_SYNC_AWS === 'true') {
  try {
    const { execSync } = require('child_process')
    const arn =
      process.env.UNICORN_AWS_SECRET_ARN ||
      'arn:aws:secretsmanager:us-east-2:644039819003:secret:debug-config-unicornsecrets-jvmCsq'
    const json = execSync(
      `aws secretsmanager get-secret-value --secret-id "${arn}" --query SecretString --output text`,
      { encoding: 'utf8', stdio: ['pipe', 'pipe', 'pipe'] }
    )
    const secret = JSON.parse(json.trim())
    const key = process.env.UNICORN_AWS_JSON_KEY || 'debug-config-unicorn-key'
    const v = secret[key]
    if (v !== undefined && v !== null && String(v).trim() !== '') {
      process.env.UNICORN_SECRET = String(v).trim()
    }
  } catch (e) {
    console.warn('[loadTestEnv] UNICORN_SYNC_AWS failed:', e.message || e)
  }
}
