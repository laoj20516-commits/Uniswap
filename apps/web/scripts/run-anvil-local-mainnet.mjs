#!/usr/bin/env node
/**
 * 本地纯 Anvil（非 fork）：`anvil --chain-id 1`，并在启动后为指定地址充值，避免 MetaMask 等外部地址报
 * `Insufficient funds for gas * price + value`（Anvil 默认只给内置 10 个测试账户发币）。
 *
 * 用法：`yarn anvil:local:mainnet`（在 apps/web 下）
 * 额外参数会原样传给 anvil，例如：`node scripts/run-anvil-local-mainnet.mjs --gas-limit 30000000`
 *
 * 环境变量（shell 优先，否则读仓库根 `.env.defaults`）：
 * - ANVIL_EXTRA_FUNDED_ADDRESSES — 逗号或空格分隔的 0x 地址列表，启动后各地址获得 ANVIL_FUND_AMOUNT_ETH
 * - ANVIL_FUND_AMOUNT_ETH — 默认 10000
 * - ANVIL_PORT — 默认 8545（若改端口，请同步 REACT_APP_LOCAL_ANVIL_RPC_1）
 * - ANVIL_PATH — anvil 可执行文件路径（可选）
 *
 * 若上述环境变量未设置，会尝试读取仓库根 `.anvil-extra-funded-addresses`（每行一个 0x 地址，`#` 开头为注释）。
 *
 * @see run-anvil-fork.mjs
 */

import { readFileSync, existsSync } from 'fs'
import { join, resolve, dirname } from 'path'
import { fileURLToPath } from 'url'
import { spawn, spawnSync } from 'child_process'
import net from 'node:net'
import { parseEther, toHex } from 'viem'
import { getRepoRootDir } from './utils/repoPaths.mjs'

function isRepoRootDir(dir) {
  return (
    existsSync(join(dir, 'packages')) &&
    (existsSync(join(dir, 'apps')) || existsSync(join(dir, 'backend')))
  )
}

function resolveRepoRoot() {
  const fromEnv = process.env.UNISWAP_MONOREPO_ROOT?.trim()
  if (fromEnv) {
    const abs = resolve(fromEnv)
    if (existsSync(join(abs, '.env.defaults'))) return abs
    if (isRepoRootDir(abs)) return abs
  }
  const scriptDir = dirname(fileURLToPath(import.meta.url))
  const fromScript = resolve(scriptDir, '..', '..', '..')
  if (isRepoRootDir(fromScript)) return fromScript
  return getRepoRootDir()
}

const repoRoot = resolveRepoRoot()
const defaultsPath = join(repoRoot, '.env.defaults')

/** @returns {Record<string, string>} */
function parseDotEnvFile(filePath) {
  if (!existsSync(filePath)) return {}
  const raw = readFileSync(filePath, 'utf-8')
  const out = {}
  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim()
    if (!trimmed || trimmed.startsWith('#')) continue
    const idx = trimmed.indexOf('=')
    if (idx <= 0) continue
    const key = trimmed.slice(0, idx).trim()
    let value = trimmed.slice(idx + 1).trim()
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1)
    }
    if (key) out[key] = value
  }
  return out
}

const fileEnv = parseDotEnvFile(defaultsPath)

function envKey(...keys) {
  for (const k of keys) {
    let v = process.env[k]
    if (v == null || String(v).trim() === '') {
      v = fileEnv[k]
    }
    if (v != null && String(v).trim() !== '') return String(v).trim()
  }
  return ''
}

function assertPortFree(port, host = '127.0.0.1') {
  return new Promise((resolveFn, reject) => {
    const srv = net.createServer()
    srv.unref()
    srv.on('error', (err) => {
      if (err && err.code === 'EADDRINUSE') {
        reject(
          new Error(
            `端口 ${port} 已被占用（${host}）。请结束占用进程或设置 ANVIL_PORT。`,
          ),
        )
      } else {
        reject(err)
      }
    })
    srv.listen(port, host, () => {
      srv.close((closeErr) => {
        if (closeErr) reject(closeErr)
        else resolveFn(undefined)
      })
    })
  })
}

function findAnvil() {
  if (process.env.ANVIL_PATH && existsSync(process.env.ANVIL_PATH)) {
    return process.env.ANVIL_PATH
  }
  const home = process.env.USERPROFILE || process.env.HOME
  if (home) {
    const foundryBin =
      process.platform === 'win32'
        ? join(home, '.foundry', 'bin', 'anvil.exe')
        : join(home, '.foundry', 'bin', 'anvil')
    if (existsSync(foundryBin)) return foundryBin
  }
  const which = process.platform === 'win32' ? 'where' : 'which'
  const w = spawnSync(which, ['anvil'], { encoding: 'utf8', shell: true })
  if (w.status === 0 && w.stdout) {
    const first = w.stdout.trim().split(/\r?\n/)[0]
    if (first && existsSync(first)) return first
  }
  return 'anvil'
}

const listenPort = envKey('ANVIL_PORT') || '8545'
const portNum = Number(listenPort)
const rpcHttpUrl = `http://127.0.0.1:${listenPort}`

function parseFundAddresses(raw) {
  if (!raw) return []
  return raw
    .split(/[\s,]+/)
    .map((s) => s.trim())
    .filter(Boolean)
    .filter((a) => /^0x[a-fA-F0-9]{40}$/.test(a))
}

/** @param {string} repoRootDir */
function readOptionalFundAddressesFile(repoRootDir) {
  const fp = join(repoRootDir, '.anvil-extra-funded-addresses')
  if (!existsSync(fp)) return ''
  const raw = readFileSync(fp, 'utf-8')
  const lines = raw
    .split(/\r?\n/)
    .map((line) => line.replace(/#.*/, '').trim())
    .filter(Boolean)
  return lines.join(',')
}

/** @param {string} addressesRaw */
async function fundExtraAddresses(addressesRaw) {
  const addresses = parseFundAddresses(addressesRaw)
  if (addresses.length === 0) return

  const amountEth = envKey('ANVIL_FUND_AMOUNT_ETH') || '10000'
  let wei
  try {
    wei = parseEther(amountEth)
  } catch {
    console.error('[anvil-local] ANVIL_FUND_AMOUNT_ETH 无效:', amountEth)
    return
  }
  const balanceHex = toHex(wei)

  for (const addr of addresses) {
    try {
      const res = await fetch(rpcHttpUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          jsonrpc: '2.0',
          id: 1,
          method: 'anvil_setBalance',
          params: [addr, balanceHex],
        }),
      })
      const json = await res.json()
      if (json.error) {
        console.error(`[anvil-local] anvil_setBalance 失败 ${addr}:`, json.error.message || json.error)
      } else {
        console.log(`[anvil-local] 已充值 ${amountEth} ETH（本地测试）→ ${addr}`)
      }
    } catch (e) {
      console.error(`[anvil-local] RPC 请求失败 ${addr}:`, e?.message || e)
    }
  }
}

async function waitForRpc(maxMs = 30000) {
  const start = Date.now()
  while (Date.now() - start < maxMs) {
    try {
      const res = await fetch(rpcHttpUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          jsonrpc: '2.0',
          id: 1,
          method: 'eth_chainId',
          params: [],
        }),
      })
      const json = await res.json()
      if (json.result != null) return
    } catch {
      // ignore
    }
    await new Promise((r) => setTimeout(r, 100))
  }
  throw new Error(`等待 Anvil RPC 就绪超时（${maxMs}ms）：${rpcHttpUrl}`)
}

const anvilBin = findAnvil()
const extraCli = process.argv.slice(2)

const anvilArgs = ['--host', '127.0.0.1', '--port', listenPort, '--chain-id', '1', ...extraCli]

const addressesToFund =
  envKey('ANVIL_EXTRA_FUNDED_ADDRESSES', 'REACT_APP_ANVIL_EXTRA_FUNDED_ADDRESSES') ||
  readOptionalFundAddressesFile(repoRoot)

if (existsSync(defaultsPath)) {
  console.log('[anvil-local] 已合并仓库根目录 .env.defaults（shell 环境变量优先）')
}
console.log('[anvil-local] 可执行文件:', anvilBin)
console.log('[anvil-local] 参数:', anvilArgs.join(' '))
if (!addressesToFund) {
  console.warn(
    '[anvil-local] 未设置 ANVIL_EXTRA_FUNDED_ADDRESSES：仅 Anvil 内置 10 个账户有余额；MetaMask 其它地址会报 Insufficient funds。',
  )
  console.warn(
    '            在仓库根 .env.defaults 增加一行（示例）：ANVIL_EXTRA_FUNDED_ADDRESSES=0x你的MetaMask地址',
  )
} else {
  console.log('[anvil-local] 将为以下地址充值:', parseFundAddresses(addressesToFund).join(', ') || '(无有效 0x 地址)')
}

async function main() {
  if (!Number.isFinite(portNum) || portNum < 1 || portNum > 65535) {
    console.error('❌ ANVIL_PORT 无效:', listenPort)
    process.exit(1)
  }
  try {
    await assertPortFree(portNum, '127.0.0.1')
  } catch (err) {
    console.error('❌', err instanceof Error ? err.message : err)
    process.exit(1)
  }

  const child = spawn(anvilBin, anvilArgs, {
    stdio: 'inherit',
    env: { ...process.env },
    shell: true,
  })

  child.on('error', (err) => {
    console.error('❌ 启动 anvil 失败:', err.message)
    process.exit(1)
  })

  const shutdown = () => {
    try {
      child.kill('SIGINT')
    } catch {
      // ignore
    }
  }
  process.on('SIGINT', shutdown)
  process.on('SIGTERM', shutdown)

  try {
    await waitForRpc()
    await fundExtraAddresses(addressesToFund)
  } catch (e) {
    console.error('❌', e instanceof Error ? e.message : e)
    shutdown()
    process.exit(1)
  }
}

main().catch((e) => {
  console.error(e)
  process.exit(1)
})
