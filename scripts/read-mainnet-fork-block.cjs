/**
 * 单一来源：主网 fork **固定**块高（Hardhat / Anvil / SOR 集成测）。
 *
 * 优先级（从高到低）：
 *   HARDHAT_FORK_BLOCK_NUMBER → SOR_MAINNET_FORK_BLOCK → ANVIL_FORK_BLOCK_NUMBER
 *   → scripts/subgraph-sync-blocks.json 的 mainnet_fork_block（正整数）
 *
 * 未命中返回 undefined：Hardhat/Anvil 对主网 fork 使用远端「当前最新块」；集成测可自带数字 fallback。
 *
 * 注意：`subgraph-sync-blocks.json` 里的 `mainnet` 会随 `update-subgraph-sync-window.mjs` 滑动，
 * 不会自动当作 fork 高度，以免与历史集成测基线冲突。要对齐子图起点与 fork，请设置 `mainnet_fork_block`，
 * 或运行 `node scripts/pin-mainnet-fork-to-subgraph-start.mjs`（把 fork 写成与当前 `mainnet` 相同）。
 *
 * 约定：子图 startBlock 应 ≤ fork 快照块（合约部署不晚于该块）。
 */

const fs = require('fs')
const path = require('path')

const CONFIG = path.join(__dirname, 'subgraph-sync-blocks.json')

const ENV_KEYS = ['HARDHAT_FORK_BLOCK_NUMBER', 'SOR_MAINNET_FORK_BLOCK', 'ANVIL_FORK_BLOCK_NUMBER']

function parsePositiveInt(v) {
  if (v == null || v === '') return undefined
  const n = parseInt(String(v), 10)
  if (!Number.isInteger(n) || n <= 0) return undefined
  return n
}

/**
 * @returns {number | undefined}
 */
function getPinnedMainnetBlockFromEnv() {
  for (const key of ENV_KEYS) {
    const n = parsePositiveInt(process.env[key])
    if (n !== undefined) return n
  }
  return undefined
}

/**
 * @returns {number | undefined}
 */
function getPinnedMainnetBlockFromJson() {
  if (!fs.existsSync(CONFIG)) return undefined
  try {
    const j = JSON.parse(fs.readFileSync(CONFIG, 'utf8'))
    const fork = parsePositiveInt(j.mainnet_fork_block)
    if (fork !== undefined) return fork
    return parsePositiveInt(j.mainnet)
  } catch {
    return undefined
  }
}

/**
 * @returns {number | undefined}
 */
function getPinnedMainnetBlock() {
  return getPinnedMainnetBlockFromEnv() ?? getPinnedMainnetBlockFromJson()
}

module.exports = {
  getPinnedMainnetBlock,
  getPinnedMainnetBlockFromEnv,
  getPinnedMainnetBlockFromJson,
}
