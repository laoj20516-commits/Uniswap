/**
 * Dual typecheck closed loop (mirrors permit2-sdk / universal-router):
 * 1) production contracts only — forge build --skip test
 * 2) contracts + Solidity tests — full forge build
 */
const { spawnSync } = require('child_process')
const path = require('path')

const node = process.execPath
const scriptsDir = __dirname

function runScript(name, extraArgs = []) {
  const result = spawnSync(node, [path.join(scriptsDir, name), ...extraArgs], {
    stdio: 'inherit',
    env: process.env,
  })
  if (result.status !== 0) {
    process.exit(result.status ?? 1)
  }
}

process.stdout.write(
  'permit2: typecheck 1/2 — forge build --skip test (contracts only; output → .forge-typecheck-contracts.log)…\n',
)
runScript('forge-build.cjs', ['--skip-test'])
process.stdout.write(
  'permit2: typecheck 2/2 — forge build (contracts + tests; via_ir can take several minutes; output → .forge-build.log)…\n',
)
runScript('forge-build.cjs')
process.stdout.write('permit2: typecheck (contracts + tests) complete\n')
