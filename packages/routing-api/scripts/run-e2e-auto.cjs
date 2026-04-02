/**
 * 一键跑 E2E：在子进程里设置 UNICORN_SYNC_AWS=true，由 loadTestEnv.cjs 用 aws CLI
 * 从 Secrets Manager 拉取 debug-config-unicorn-key（与 Lambda UNICORN_SECRET 一致）。
 * 需：aws CLI、已配置凭证；UNISWAP_ROUTING_API / ARCHIVE 等均在仓库根 .env.defaults（或由其中 Infura/Alchemy 派生）。
 */
const path = require('path')
const { spawnSync } = require('child_process')

const pkgRoot = path.join(__dirname, '..')
const mochaBin = path.join(pkgRoot, '..', '..', 'node_modules', 'mocha', 'bin', 'mocha')
const quoteTest = path.join(pkgRoot, 'test', 'mocha', 'e2e', 'quote.test.ts')
const loadTestEnv = path.join(pkgRoot, 'test', 'mocha', 'loadTestEnv.cjs')

const env = { ...process.env, UNICORN_SYNC_AWS: 'true' }
const r = spawnSync(
  process.execPath,
  [
    '-r',
    'ts-node/register/transpile-only',
    '-r',
    loadTestEnv,
    mochaBin,
    quoteTest,
    '--timeout',
    '600000',
  ],
  { stdio: 'inherit', cwd: pkgRoot, env }
)
process.exit(r.status === null ? 1 : r.status)
