#!/usr/bin/env node
/**
 * Child probe for resolve-hardhat-env: print `OK <url>` or list failures on stderr / exit 1.
 */
const path = require('path')
const { loadRepoEnvLayered } = require('../../../scripts/load-repo-env-layered.cjs')

const PACKAGE_ROOT = path.resolve(__dirname, '..')
loadRepoEnvLayered(PACKAGE_ROOT)
try {
  require('dotenv').config({ path: path.join(PACKAGE_ROOT, '.env'), override: false })
} catch {
  // optional
}

const {
  UR_FORK_BLOCK,
  selectWorkingForkUrl,
  installOutboundProxyDispatcher,
} = require('./resolve-hardhat-env.cjs')

const blockNumber = Number(process.argv[2] || UR_FORK_BLOCK)

;(async () => {
  installOutboundProxyDispatcher()
  const { url, failures } = await selectWorkingForkUrl(blockNumber)
  if (!url) {
    process.stderr.write(failures.map((f) => `  - ${f}`).join('\n') + '\n')
    process.exit(1)
  }
  process.stdout.write(`OK ${url}\n`)
})().catch((err) => {
  process.stderr.write(`${err.stack || err.message}\n`)
  process.exit(1)
})
