/**
 * List deploy:* script names and turbo task keys for all chains.
 */
const { discoverDeployChains } = require('./deploy-chains-shared.cjs')

const PACKAGE_NAME = '@laotl5342/universal-router'

for (const { chainKey, contract, file } of discoverDeployChains()) {
  console.log(`${chainKey}\tdeploy:${chainKey}\t${PACKAGE_NAME}#deploy:${chainKey}\t${file} (${contract})`)
}
