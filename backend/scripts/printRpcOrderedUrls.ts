#!/usr/bin/env tsx
/**
 * 打印每条 Universe 链在后端使用的「有序 RPC URL 列表」（与 getOrderedRpcUrls / /api/rpc / AlphaRouter 同源）。
 *
 * ## 运行方式（在仓库根目录或 backend 目录均可）
 *
 * ```bash
 * cd backend && yarn print:rpc-urls
 * ```
 *
 * 或：
 *
 * ```bash
 * yarn workspace backend print:rpc-urls
 * ```
 *
 * 或直接使用 tsx：
 *
 * ```bash
 * cd backend && npx tsx scripts/printRpcOrderedUrls.ts
 * ```
 *
 * ### 可选参数
 *
 * - **`--ref`**：每条链额外打印与 **`chainInfo`「QuickNode + 公共 Default」** 对齐的参考列表（`getResolvedRpcUrlList`，见 `rpcConfig.ts`），用于对照顺序；与含 `RPC_URL_*`/Anvil 的完整列表不同属正常。
 * - **`--compact`**：每链一行摘要（含 `--ref` 时附加 ref 首条）。
 *
 * ## 环境变量从哪读
 *
 * 1. 仓库根目录 `.env.defaults`（override: false，与 `src/config/env.ts` 一致）
 * 2. 若存在仓库根目录 `.env`，再加载一次（override: true，便于本地覆盖；注意：仅启动本脚本时生效，
 *    若你的 `yarn dev` 未加载 `.env`，则脚本与长期运行的 backend 可能不一致，以实际进程为准）
 *
 * ## 输出说明
 *
 * - 导入 `rpcConfig` 会间接加载 `logger` → `config/env`，控制台可能先出现一行「开发环境配置」，属正常。
 * - `chainId`：与 `ALL_CHAIN_IDS`（Universe）一致，**Solana(101) 在数组中可能重复，本脚本会去重后打印**
 * - `first`：`getRpcProviderByChainId` / AlphaRouter 实际使用的首条 URL
 * - `all`：完整尝试顺序（代理会按序转发直到成功）
 * - 列表为空时 AlphaRouter 会报 `no RPC provider for chainId …`
 * - `RPC_LOCAL_NODE_URL` / `RPC_LOCAL_NODE_EXCLUSIVE` 与 `getOrderedRpcUrls` 一致，见 `.env.defaults` 注释
 */

import dotenv from 'dotenv'
import fs from 'fs'
import { resolve } from 'path'
import { ALL_CHAIN_IDS } from '../src/constants/chainAddresses.js'
import { getOrderedRpcUrls, getResolvedRpcUrlList } from '../src/utils/rpcConfig.js'
import { getRepoRootDir } from '../src/utils/runtimePaths.js'

const args = process.argv.slice(2)
const showRef = args.includes('--ref')
const compact = args.includes('--compact')

const repoRoot = getRepoRootDir()
// Same order as backend `loadRepoEnvDefaults`: .env.defaults → .env → .env.local
const envFiles = [
  resolve(repoRoot, '.env.defaults'),
  resolve(repoRoot, '.env'),
  resolve(repoRoot, '.env.local'),
] as const
const loaded: string[] = []
for (const p of envFiles) {
  if (!fs.existsSync(p)) {
    continue
  }
  dotenv.config({ path: p, override: !p.endsWith('.env.defaults') })
  loaded.push(p.slice(repoRoot.length + 1).replace(/\\/g, '/'))
}

function maskUrl(url: string): string {
  return url.replace(/(\.quiknode\.pro\/)([a-f0-9]{8})[a-f0-9]+/i, '$1$2…')
}

console.log('=== printRpcOrderedUrls ===')
console.log(`repo root: ${repoRoot}`)
console.log(`loaded: ${loaded.length ? loaded.join(' ') : '(none)'}`)
console.log('env hints:', {
  RPC_URL: process.env.RPC_URL ? '(set)' : '(empty)',
  MAINNET_RPC_URL: process.env.MAINNET_RPC_URL ? '(set)' : '(empty)',
  RPC_URL_1: process.env.RPC_URL_1 ? '(set)' : '(empty)',
  QUICKNODE_ENDPOINT_NAME: process.env.QUICKNODE_ENDPOINT_NAME ? '(set)' : '(empty)',
  QUICKNODE_ENDPOINT_TOKEN: process.env.QUICKNODE_ENDPOINT_TOKEN ? '(set)' : '(empty)',
  RPC_ALLOW_LEGACY_CRA_SOR_FALLBACK: process.env.RPC_ALLOW_LEGACY_CRA_SOR_FALLBACK
    ? `(set=${process.env.RPC_ALLOW_LEGACY_CRA_SOR_FALLBACK})`
    : process.env.RPC_ALLOW_REACT_APP_FALLBACK
    ? `(deprecated alias=${process.env.RPC_ALLOW_REACT_APP_FALLBACK})`
    : '(empty)',
})
console.log('')

const rows: { chainId: number; count: number; first: string | null }[] = []

/** ALL_CHAIN_IDS 当前实现里 Solana(101) 可能同时出现在主网序与测试网序，去重后打印 */
const uniqueChainIds: number[] = []
const seen = new Set<number>()
for (const id of ALL_CHAIN_IDS) {
  if (seen.has(id)) {
    continue
  }
  seen.add(id)
  uniqueChainIds.push(id)
}

for (const chainId of uniqueChainIds) {
  const urls = getOrderedRpcUrls(chainId)
  const first = urls[0] ?? null
  rows.push({ chainId, count: urls.length, first })
  const refList = showRef || compact ? getResolvedRpcUrlList(chainId) : []
  const refFirst = refList[0] ? maskUrl(refList[0]) : '(none)'

  if (compact) {
    console.log(
      `chainId=${chainId} count=${urls.length} first=${
        first ? maskUrl(first) : '(null)'
      } | refQnFb[0]=${refFirst} (n=${refList.length})`,
    )
    continue
  }

  console.log(`--- chainId ${chainId} (${urls.length} URL(s)) ---`)
  if (urls.length === 0) {
    console.log('  (empty → AlphaRouter / getRpcProviderByChainId 会失败)')
  } else {
    urls.forEach((u, i) => {
      console.log(`  [${i + 1}] ${maskUrl(u)}`)
    })
  }
  if (showRef) {
    console.log(`  [chainInfo ref: QuickNode + FALLBACK only, ${refList.length} url(s)]`)
    if (refList.length === 0) {
      console.log('  (no QuickNode mapping / no FALLBACK row — 见 rpcConfig)')
    } else {
      refList.forEach((u, i) => {
        console.log(`  ref[${i + 1}] ${maskUrl(u)}`)
      })
    }
  }
  console.log('')
}

const bad = rows.filter((r) => r.count === 0)
if (bad.length > 0) {
  console.warn('⚠ 以下 chainId 无可用 RPC URL:', bad.map((r) => r.chainId).join(', '))
  process.exitCode = 1
} else {
  console.log('✓ 所有链（ALL_CHAIN_IDS 去重后）均至少有一条 RPC URL')
}
