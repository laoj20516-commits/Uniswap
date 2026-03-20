#!/usr/bin/env node
/**
 * 仅从仓库根目录 .env.defaults 读取 QuickNode 配置，启动 Anvil 分叉链。
 * 用法: node scripts/run-anvil-fork.mjs mainnet | base
 * 不依赖 bash，Windows 下可直接运行。
 */

import { readFileSync, existsSync } from 'fs'
import { join } from 'path'
import { spawn } from 'child_process'
import { getRepoRootDir } from './utils/repoPaths.mjs'

const repoRoot = getRepoRootDir()
const defaultsPath = join(repoRoot, '.env.defaults')

if (!existsSync(defaultsPath)) {
  console.error('❌ 未找到 .env.defaults:', defaultsPath)
  process.exit(1)
}

const raw = readFileSync(defaultsPath, 'utf-8')
const env = {}
for (const line of raw.split(/\r?\n/)) {
  const trimmed = line.trim()
  if (!trimmed || trimmed.startsWith('#')) continue
  const idx = trimmed.indexOf('=')
  if (idx <= 0) continue
  const key = trimmed.slice(0, idx).trim()
  const value = trimmed.slice(idx + 1).trim()
  if (key) env[key] = value
}

const name =
  process.env.REACT_APP_QUICKNODE_ENDPOINT_NAME ||
  process.env.QUICKNODE_ENDPOINT_NAME ||
  env.REACT_APP_QUICKNODE_ENDPOINT_NAME ||
  env.QUICKNODE_ENDPOINT_NAME
const token =
  process.env.REACT_APP_QUICKNODE_ENDPOINT_TOKEN ||
  process.env.QUICKNODE_ENDPOINT_TOKEN ||
  env.REACT_APP_QUICKNODE_ENDPOINT_TOKEN ||
  env.QUICKNODE_ENDPOINT_TOKEN

if (!name || !token) {
  console.error('❌ 请在 .env.defaults 中配置 REACT_APP_QUICKNODE_ENDPOINT_NAME 与 REACT_APP_QUICKNODE_ENDPOINT_TOKEN')
  process.exit(1)
}

const mode = process.argv[2] === 'base' ? 'base' : 'mainnet'
const forkUrl =
  mode === 'base'
    ? `https://${name}.base-mainnet.quiknode.pro/${token}`
    : `https://${name}.quiknode.pro/${token}`

const args = ['--fork-url', forkUrl]
if (mode === 'base') args.push('--port', '8546')

console.log('[anvil] 从 .env.defaults 加载 QuickNode 配置')
console.log('[anvil] 模式:', mode, '| fork-url:', forkUrl.replace(token, '***'))
console.log('[anvil] 启动 anvil... (Ctrl+C 退出)\n')

const child = spawn('anvil', args, {
  stdio: 'inherit',
  env: { ...process.env, RUST_LOG: 'debug' },
  shell: true,
})

child.on('error', (err) => {
  console.error('❌ 启动 anvil 失败:', err.message)
  console.error('   请确认已安装 Foundry (anvil): https://book.getfoundry.sh/getting-started/installation')
  process.exit(1)
})

child.on('exit', (code) => {
  process.exit(code ?? 0)
})
