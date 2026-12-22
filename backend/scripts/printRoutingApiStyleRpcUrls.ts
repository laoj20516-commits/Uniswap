#!/usr/bin/env tsx
/**
 * 将 **routing-api** 风格的 env（`INFURA_137=projectId`、`QUICKNODE_137=name,token`、`UNIRPC_0=baseUrl` 等）
 * 通过 **`scripts/lib/routingApiGenerateProviderUrl.ts`**（与 **`packages/routing-api/lib/rpc/utils.ts`** 同源）拼成 **完整 HTTPS**，
 * 并打印为可粘贴到 Interface 后端的 **`RPC_URL_<chainId>`** / **`RPC_URL_1`** 建议行。
 *
 * **不**被 Express 运行时引用；仅本地/CI 一次性从令牌生成 URL。
 * Interface 生产/本地官方路径请用 **`yarn print:rpc-urls`**（`rpcConfig.getOrderedRpcUrls` /
 * `QUICKNODE_ENDPOINT_NAME`+`TOKEN`，与 `chainInfo.getQuicknodeEndpointUrl` 一致）。
 *
 * ```bash
 * yarn workspace backend print:rpc-routing-style
 * ```
 *
 * 依赖：当前 shell 已 `export` 或在仓库根 `.env.defaults` / `.env` / `.env.local` 中配置了
 * **routing-api 式**键（与 `rpcProviderProdConfig.json` 一致）。本脚本**不会**从
 * `INFURA_KEY` / `QUICKNODE_ENDPOINT_*` 推导那些键。
 */

import dotenv from 'dotenv'
import fs from 'fs'
import { dirname, join, resolve } from 'path'
import { fileURLToPath } from 'url'
import { generateProviderUrl } from './lib/routingApiGenerateProviderUrl.js'

const __dirname = dirname(fileURLToPath(import.meta.url))
const repoRoot = resolve(__dirname, '../..')

for (const name of ['.env.defaults', '.env', '.env.local'] as const) {
  const p = join(repoRoot, name)
  if (fs.existsSync(p)) {
    dotenv.config({ path: p, override: name !== '.env.defaults' })
  }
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
    'Reads routing-api env keys (QUICKNODE_137 / INFURA_1 / UNIRPC_0). For Interface official order use: yarn workspace backend print:rpc-urls\n',
  )

  let printed = 0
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
        printed += 1
      } catch (e) {
        console.warn(`# skip ${envKey} chain ${chainId}:`, e instanceof Error ? e.message : e)
      }
    }
  }

  if (printed === 0) {
    console.log(
      'No routing-api style keys set. Interface local/prod: set INFURA_KEY + MAINNET_RPC_URL / RPC_URL_* and/or QUICKNODE_ENDPOINT_NAME+TOKEN, then run yarn workspace backend print:rpc-urls',
    )
  }
}

main()
