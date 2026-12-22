import { spawnSync } from 'node:child_process'

process.env.UPDATE_SNAPSHOT = '1'
const result = spawnSync('hardhat', ['test', 'test/SwapRouter.gas.spec.ts'], {
  stdio: 'inherit',
  shell: true,
  env: process.env,
})
process.exit(result.status ?? 1)
