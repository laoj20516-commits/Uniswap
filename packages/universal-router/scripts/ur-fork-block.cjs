/**
 * Universal Router mainnet fork pin — single source shared by Hardhat + Forge helpers.
 * Aligned with apps/web `pinned-blocks.json` (Anvil --pinned / production snapshot).
 */
const fs = require('fs')
const path = require('path')

function readPinnedMainnetForkBlock() {
  const pinnedPath = path.join(
    __dirname,
    '../../../apps/web/src/test-fixtures/chain/pinned-blocks.json',
  )
  const json = JSON.parse(fs.readFileSync(pinnedPath, 'utf8'))
  const n = Number(json?.mainnet?.forkBlockNumber)
  if (!Number.isFinite(n) || n <= 0) {
    throw new Error(`[ur-fork-block] invalid mainnet.forkBlockNumber in ${pinnedPath}`)
  }
  return n
}

/** @type {number} */
const UR_MAINNET_FORK_BLOCK = readPinnedMainnetForkBlock()

module.exports = {
  UR_MAINNET_FORK_BLOCK,
  readPinnedMainnetForkBlock,
}
