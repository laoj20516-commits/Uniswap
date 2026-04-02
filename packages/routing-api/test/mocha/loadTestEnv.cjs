const dotenv = require('dotenv')
const { envDefaultsPathFrom } = require('../../scripts/resolve-repo-env-defaults.cjs')

// 仅从仓库根目录 .env.defaults 加载（由 resolve-repo-env-defaults 向上查找，等价于 monorepo 根下该文件）
dotenv.config({ path: envDefaultsPathFrom(__dirname), override: true })

function nonempty(v) {
  return v !== undefined && v !== null && String(v).trim() !== ''
}

/**
 * routing-api 测试读的是 GQL_* / ARCHIVE_*；根目录 .env.defaults 里通常是 REACT_APP_* / GRAPH_NODE_*。
 * 仅在对应变量未显式设置时，从已有键派生，避免重复维护两套名字。
 *
 * ARCHIVE_NODE_RPC：优先显式值；否则按顺序尝试 Graph 子图变量、Alchemy/Infura 主网 RPC、
 * REACT_APP_MAINNET_RPC_URL / REACT_APP_RPC_URL / REACT_APP_INFURA_URL 等，最后用 INFURA_KEY 拼 mainnet URL。
 * UNICORN_SECRET：与 RPC 无关；来自 .env.defaults 明文，或 UNICORN_SYNC_AWS（仍须在 .env.defaults 中设为 true）从 AWS 拉取。
 */
const DEFAULT_PUBLIC_GQL = 'https://interface.gateway.uniswap.org/v1/graphql'

if (!nonempty(process.env.GQL_URL)) {
  if (nonempty(process.env.GRAPHQL_URL_OVERRIDE)) {
    process.env.GQL_URL = process.env.GRAPHQL_URL_OVERRIDE
  } else if (nonempty(process.env.REACT_APP_UNISWAP_BASE_API_URL)) {
    const u = process.env.REACT_APP_UNISWAP_BASE_API_URL
    // 根目录 .env.defaults 常为 localhost:4000 或相对路径；未起本地 backend 时 integ 需公网 Data API
    const isLocalOrRelative = u.startsWith('/') || /localhost|127\.0\.0\.1/i.test(u)
    process.env.GQL_URL = isLocalOrRelative ? DEFAULT_PUBLIC_GQL : u
  } else {
    process.env.GQL_URL = DEFAULT_PUBLIC_GQL
  }
}

if (!nonempty(process.env.GQL_H_ORGN)) {
  process.env.GQL_H_ORGN =
    process.env.REACT_APP_APP_ORIGIN_OVERRIDE ||
    process.env.PUBLIC_ORIGIN ||
    'https://app.uniswap.org'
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

// UNISWAP_ROUTING_API：与 ROUTING_API_BASE_URL 等价别名（避免重复维护）
if (!nonempty(process.env.UNISWAP_ROUTING_API)) {
  process.env.UNISWAP_ROUTING_API =
    process.env.ROUTING_API_BASE_URL || process.env.VITE_UNISWAP_ROUTING_API || ''
}

// 可选：用 aws CLI 从 Secrets Manager 拉取 JSON 键 debug-config-unicorn-key（与 Lambda UNICORN_SECRET 对齐）
// 需已配置 AWS 凭证；未设置 UNICORN_SECRET 且 UNICORN_SYNC_AWS=true 时执行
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
