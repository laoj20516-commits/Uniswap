import * as dotenv from 'dotenv'
import dotenvExpand from 'dotenv-expand'
import { existsSync } from 'fs'
import { resolve } from 'path'
import { registerCustomArbitrumNetwork } from '@arbitrum/sdk'

// 1) 若在 monorepo 内，优先加载根目录 env.defaults（从当前工作目录向上找）
const cwd = process.cwd()
// 从 arb-token-lists 到 monorepo 根目录共 6 层
const rootEnvPaths = [
  resolve(cwd, '../../../../../../.env.defaults'),
]
for (const p of rootEnvPaths) {
  if (existsSync(p)) {
    const loaded = dotenv.config({ path: p })
    if (loaded.parsed) dotenvExpand.expand(loaded)
    break
  }
}

// 2) 再加载本包 .env（可覆盖上述）
const localEnv = dotenv.config()
dotenvExpand.expand(localEnv)

// 3) 将 env.defaults 常见变量名映射为本包所需变量（仅当本包变量未设置时）
const map = (from: string | undefined, to: string) => {
  if (from && !process.env[to]) process.env[to] = from
}
map(process.env.MAINNET_RPC_URL, 'MAINNET_RPC')
map(process.env.REACT_APP_MAINNET_RPC_URL, 'MAINNET_RPC')
map(process.env.RPC_URL_42161, 'ARB_ONE_RPC')
map(process.env.REACT_APP_RPC_URL_42161, 'ARB_ONE_RPC')
map(process.env.RPC_URL_11155111, 'SEPOLIA_RPC')
map(process.env.REACT_APP_RPC_URL_11155111, 'SEPOLIA_RPC')
map(process.env.RPC_URL_8453, 'BASE_RPC')
map(process.env.REACT_APP_RPC_URL_8453, 'BASE_RPC')

import { customNetworks } from './customNetworks'

;(async () => {
  customNetworks.forEach((network) => registerCustomArbitrumNetwork(network))
})()
