#!/usr/bin/env node
/**
 * 从 .env.defaults 生成 docker/graph-node-config.toml（单一数据源）。
 * 仅读取仓库根 .env.defaults，再与 process.env 合并（后者优先）。
 *
 * 使用的变量（均在仓库根 .env.defaults 中配置）：
 *   GRAPH_NODE_POSTGRES_HOST, GRAPH_NODE_POSTGRES_USER, GRAPH_NODE_POSTGRES_PASSWORD, GRAPH_NODE_POSTGRES_DB
 *   GRAPH_NODE_POSTGRES_POOL_SIZE（可选，默认 10）
 *   GRAPH_NODE_MAINNET_RPC_URL（优先）, GRAPH_NODE_BASE_RPC_URL；主网未设时回退到 REACT_APP_ALCHEMY_ETHEREUM_RPC、CHAINSTACK_ETHEREUM_RPC_URL
 *
 * 用法：在仓库根执行 node scripts/generate-graph-node-config.mjs
 *       输出写入 docker/graph-node-config.toml；修改 .env.defaults 后重新运行并重启 graph-node。
 */

import path from 'node:path'
import fs from 'node:fs'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const REPO_ROOT = path.resolve(__dirname, '..')
const OUT_PATH = path.join(REPO_ROOT, 'docker', 'graph-node-config.toml')

/** 仅从 .env.defaults 读取环境变量（不读 .env / .env.local） */
function readEnvFromDefaults(dir = REPO_ROOT) {
  const env = {}
  const file = path.join(dir, '.env.defaults')
  if (!fs.existsSync(file)) return env
  const raw = fs.readFileSync(file, 'utf8')
  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim()
    if (!trimmed || trimmed.startsWith('#')) continue
    const idx = trimmed.indexOf('=')
    if (idx <= 0) continue
    const key = trimmed.slice(0, idx).trim()
    const value = trimmed.slice(idx + 1).trim()
    if (key) env[key] = value
  }
  return env
}

/** 对 postgres 连接串中的密码做 URL 编码（如 & -> %26） */
function encodePostgresPassword(raw) {
  return encodeURIComponent(raw).replace(/%2F/g, '/')
}

const fileEnv = readEnvFromDefaults(REPO_ROOT)
const env = { ...fileEnv, ...process.env }

const host = env.GRAPH_NODE_POSTGRES_HOST ?? env.postgres_host ?? 'postgres'
const user = env.GRAPH_NODE_POSTGRES_USER ?? env.postgres_user ?? 'postgres'
const password = env.GRAPH_NODE_POSTGRES_PASSWORD ?? env.postgres_pass ?? ''
const db = env.GRAPH_NODE_POSTGRES_DB ?? env.postgres_db ?? 'graph_node'
const poolSize = env.GRAPH_NODE_POSTGRES_POOL_SIZE ?? '10'
const mainnetRpc = env.GRAPH_NODE_MAINNET_RPC_URL ?? env.REACT_APP_ALCHEMY_ETHEREUM_RPC ?? env.CHAINSTACK_ETHEREUM_RPC_URL ?? 'https://eth-mainnet.g.alchemy.com/v2/SVLDToYkI6Miweyrv2DGTMpskqU_g9ZB'
const mainnetRpcFallback = env.GRAPH_NODE_MAINNET_RPC_FALLBACK || env.REACT_APP_INFURA_URL || ''
const baseRpc = env.GRAPH_NODE_BASE_RPC_URL ?? env.base?.split(':')[1] ?? 'https://mainnet.base.org'

const connection = `postgresql://${user}:${encodePostgresPassword(password)}@${host}/${db}`

// Graph Node 0.41+ 要求 provider label 不含下划线，用 mainnet2 作 fallback 标签（与 config.md 示例一致）
const mainnetProviderEntries = mainnetRpcFallback
  ? `  { label = "mainnet", url = "${mainnetRpc}", features = ["archive"] },\n  { label = "mainnet2", url = "${mainnetRpcFallback}", features = ["archive"] }`
  : `  { label = "mainnet", url = "${mainnetRpc}", features = ["archive"] }`

const toml = `# Graph Node 配置（由 scripts/generate-graph-node-config.mjs 从 .env.defaults 生成，请勿手改）
# 用于 docker-compose 挂载，graph-node 以 --config 启动，支持 mainnet + base（V4 子图）
# 文档: https://github.com/graphprotocol/graph-node/blob/master/docs/config.md
#
# 与“部署脚本”配置的关系：
# - 本文件：Graph Node 服务端（链 RPC、postgres、indexer）。改链或数据库请改 .env.defaults 后重新运行生成脚本并重启 graph-node。
# - 仓库根 .env.defaults：部署脚本用的 Graph Node / IPFS 地址（GRAPH_NODE_LOCAL_URL、IPFS_LOCAL_URL）。

[store]
[store.primary]
connection = "${connection}"
pool_size = ${poolSize}

[chains]
ingestor = "block_ingestor"
# mainnet/base 需 features = ["archive"]，否则 V3/Volume/crvUSD 子图报 NodeCapabilities { archive: true } not found
# 主网配两个 provider 时，403/503 会尝试 fallback
[chains.mainnet]
shard = "primary"
provider = [
${mainnetProviderEntries}
]
[chains.base]
shard = "primary"
provider = [
  { label = "base", url = "${baseRpc}", features = ["archive"] }
]

[deployment]
[[deployment.rule]]
indexers = ["index_node_0"]
`

fs.mkdirSync(path.dirname(OUT_PATH), { recursive: true })
fs.writeFileSync(OUT_PATH, toml, 'utf8')
console.log('Written:', OUT_PATH)
