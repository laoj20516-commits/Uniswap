#!/usr/bin/env tsx
/**
 * 将 **routing-api** 风格的 env（`INFURA_137=projectId`、`QUICKNODE_137=name,token`、`UNIRPC_0=baseUrl` 等）
 * 通过 **`scripts/lib/routingApiGenerateProviderUrl.ts`**（与 **`packages/routing-api/lib/rpc/utils.ts`** 同源）拼成 **完整 HTTPS**，
 * 并打印为可粘贴到 Interface 后端的 **`RPC_URL_<chainId>`** / **`RPC_URL_1`** 建议行。
 *
 * **不**被 Express 运行时引用；仅本地/CI 一次性从令牌生成 URL。
 *
 * ```bash
 * yarn workspace backend print:rpc-routing-style
 * ```
 *
 * 依赖：当前 shell 已 `export` 或在仓库根 `.env` / `.env.defaults` 中配置了上述键（与
 * `packages/routing-api/lib/rpc/GlobalRpcProviders` / `rpcProviderProdConfig.json` 一致）。
 */

import fs from 'fs'
import { dirname, join, resolve } from 'path'
import { fileURLToPath } from 'url'
import dotenv from 'dotenv'
import { generateProviderUrl } from './lib/routingApiGenerateProviderUrl.js'

const __dirname = dirname(fileURLToPath(import.meta.url))
const repoRoot = resolve(__dirname, '../..')
const defaultsPath = join(repoRoot, '.env.defaults')
if (fs.existsSync(defaultsPath)) {
  dotenv.config({ path: defaultsPath, override: false })
}
const envLocal = join(repoRoot, '.env')
if (fs.existsSync(envLocal)) {
  dotenv.config({ path: envLocal, override: true })
}

type ProdRow = {
  chainId: number
  providerUrls?: string[]
}

function main(): void {
  const configPath = join(repoRoot, 'packages/routing-api/lib/config/rpcProviderProdConfig.json')
  const raw = fs.readFileSync(configPath, 'utf-8')
  const prod = JSON.parse(raw) as ProdRow[]

  console.log('=== printRoutingApiStyleRpcUrls ===')
  console.log(`repo root: ${repoRoot}`)
  console.log(
    'Reads env keys like QUICKNODE_137 / INFURA_1 / UNIRPC_0; outputs suggested RPC_URL_* lines for Interface backend.\n',
  )

  for (const row of prod) {
    const { chainId } = row
    if (!row.providerUrls?.length) {
      continue
    }
    for (const envKey of row.providerUrls) {
      const val = process.env[envKey]?.trim()
      if (!val) {
        continue
      }
      try {
        const url = generateProviderUrl(envKey, val, chainId)
        const rpcLine = chainId === 1 ? `RPC_URL_1=${url}` : `RPC_URL_${chainId}=${url}`
        console.log(`# ${envKey} → chainId ${chainId}`)
        console.log(rpcLine)
        if (chainId === 1) {
          console.log(`MAINNET_RPC_URL=${url}`)
        }
        console.log('')
      } catch (e) {
        console.warn(`# skip ${envKey} chain ${chainId}:`, e instanceof Error ? e.message : e)
      }
    }
  }
}

main()
