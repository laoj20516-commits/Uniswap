/**
 * 仅从 monorepo 根目录 `.env.defaults` 注入 process.env（override: false，已有环境变量优先）。
 */
const dotenv = require('dotenv')
const { envDefaultsPathFrom } = require('./resolve-repo-env-defaults.cjs')

function loadMonorepoEnvDefaults() {
  dotenv.config({ path: envDefaultsPathFrom(__dirname), override: false })
}

module.exports = loadMonorepoEnvDefaults
