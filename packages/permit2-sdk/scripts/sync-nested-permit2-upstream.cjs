#!/usr/bin/env node
/**
 * Restore nested `permit2/` to the Uniswap/sdks forge pin (Uniswap/permit2 @ 0ded3a98).
 *
 * Do NOT copy workspace packages/permit2 here — cc56ad0 (solmate/src) breaks CREATE2 +
 * remappings for this closed loop (0ded3a98 uses solmate/tokens).
 */
const fs = require('fs')
const path = require('path')
const { execSync } = require('child_process')

const UPSTREAM_COMMIT = '0ded3a98b83ccce4cf4eda7f7d4c974b1d6f09f9'
const sdkDir = path.resolve(__dirname, '..')
const nestedDir = path.join(sdkDir, 'permit2')
const tmpDir = path.join(sdkDir, '.permit2-upstream-sync')

function run(cmd, opts = {}) {
  execSync(cmd, {
    stdio: 'inherit',
    shell: process.platform === 'win32',
    ...opts,
  })
}

function copyTree(from, to) {
  if (!fs.existsSync(from)) {
    return
  }
  if (fs.existsSync(to)) {
    fs.rmSync(to, { recursive: true, force: true })
  }
  fs.cpSync(from, to, { recursive: true })
}

function main() {
  if (fs.existsSync(tmpDir)) {
    fs.rmSync(tmpDir, { recursive: true, force: true })
  }

  process.stdout.write(`permit2-sdk: cloning Uniswap/permit2 @ ${UPSTREAM_COMMIT.slice(0, 8)}…\n`)
  run(`git clone --filter=blob:none --no-checkout https://github.com/Uniswap/permit2.git "${tmpDir}"`, {
    cwd: sdkDir,
  })
  run(`git fetch --depth 1 origin ${UPSTREAM_COMMIT}`, { cwd: tmpDir })
  run(`git checkout ${UPSTREAM_COMMIT}`, { cwd: tmpDir })
  run('git submodule update --init --recursive', { cwd: tmpDir })

  for (const rel of ['src', 'test', 'script', 'lib', 'foundry.toml', 'remappings.txt', '.gas-snapshot']) {
    copyTree(path.join(tmpDir, rel), path.join(nestedDir, rel))
  }

  fs.rmSync(tmpDir, { recursive: true, force: true })
  process.stdout.write(
    'permit2-sdk: nested permit2/ synced from upstream pin. Re-run `yarn test:forge` and commit interop.json if writeInterop PERMIT2_ADDRESS changed.\n'
  )
}

main()
