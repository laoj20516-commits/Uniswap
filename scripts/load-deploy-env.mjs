#!/usr/bin/env node
/**
 * 统一加载「本地子图部署」用的 Graph Node / IPFS 地址。
 * 供 deploy-local.mjs 与 deploy-all-subgraphs-local.mjs 使用。
 *
 * 优先级：命令行参数 > 已设置的 process.env > .env.defaults > 默认值
 * 环境仅从 repoRoot 下的 .env.defaults 读取（不读 .env / .env.local）。
 *
 * 变量名：GRAPH_NODE_LOCAL_URL / IPFS_LOCAL_URL（推荐），或 GRAPH_NODE_URL / IPFS_URL
 */

import path from 'node:path'
import fs from 'node:fs'

const DEFAULT_GRAPH_NODE_URL = 'http://localhost:8000'
const DEFAULT_IPFS_URL = 'http://localhost:5001'

/**
 * 从目录下读取 .env 类文件，解析 KEY=VALUE（单行、无引号），返回对象。
 * @param {string} dir
 * @param {string[]} filenames
 * @returns {Record<string, string>}
 */
function readEnvFiles(dir, filenames = ['.env.defaults']) {
  const env = {}
  for (const name of filenames) {
    const file = path.join(dir, name)
    if (!fs.existsSync(file)) continue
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
  }
  return env
}

/**
 * 从命令行参数中解析 --graph-node-url=URL 和 --ipfs-url=URL。
 * @param {string[]} argv
 * @returns {{ graphNodeUrl?: string, ipfsUrl?: string }}
 */
function parseArgv(argv) {
  let graphNodeUrl
  let ipfsUrl
  for (const arg of argv) {
    if (arg.startsWith('--graph-node-url=')) graphNodeUrl = arg.slice('--graph-node-url='.length)
    if (arg.startsWith('--ipfs-url=')) ipfsUrl = arg.slice('--ipfs-url='.length)
  }
  return { graphNodeUrl, ipfsUrl }
}

/**
 * 获取本地部署用的 Graph Node 与 IPFS URL。
 * @param {string} repoRoot - 仓库根目录（用于读取 .env 文件）
 * @param {string[]} argv - process.argv.slice(2)，用于 --graph-node-url / --ipfs-url
 * @returns {{ graphNodeUrl: string, ipfsUrl: string, adminUrl: string }}
 */
export function getDeployUrls(repoRoot, argv = []) {
  const fromFiles = readEnvFiles(repoRoot)
  const fromArgv = parseArgv(argv)

  const graphNodeUrl =
    fromArgv.graphNodeUrl ??
    process.env.GRAPH_NODE_LOCAL_URL ??
    process.env.GRAPH_NODE_URL ??
    fromFiles.GRAPH_NODE_LOCAL_URL ??
    fromFiles.GRAPH_NODE_URL ??
    DEFAULT_GRAPH_NODE_URL

  const ipfsUrl =
    fromArgv.ipfsUrl ??
    process.env.IPFS_LOCAL_URL ??
    process.env.IPFS_URL ??
    fromFiles.IPFS_LOCAL_URL ??
    fromFiles.IPFS_URL ??
    DEFAULT_IPFS_URL

  const adminUrl = graphNodeUrl.replace(/:[\d]+$/, '') + ':8020'

  return { graphNodeUrl, ipfsUrl, adminUrl }
}
