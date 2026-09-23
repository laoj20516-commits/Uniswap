/**
 * Dual typecheck closed loop:
 * 1) library crate only — cargo check
 * 2) library unit/integration tests — cargo test --no-run --lib
 *    (examples/ are historical ethers-rs samples and are not part of the WASM surface)
 */
const { spawnSync } = require('child_process')
const fs = require('fs')
const os = require('os')
const path = require('path')

const packageRoot = path.join(__dirname, '..')

function resolveCargo() {
  const fromPath = spawnSync('cargo', ['--version'], {
    encoding: 'utf8',
    shell: process.platform === 'win32',
  })
  if (fromPath.status === 0) return 'cargo'
  const candidates = [
    path.join(os.homedir(), '.cargo', 'bin', process.platform === 'win32' ? 'cargo.exe' : 'cargo'),
  ]
  for (const c of candidates) {
    if (fs.existsSync(c)) return c
  }
  throw new Error('cargo not found on PATH or ~/.cargo/bin')
}

function run(args) {
  const cargo = resolveCargo()
  const result = spawnSync(cargo, args, {
    cwd: packageRoot,
    stdio: 'inherit',
    env: process.env,
  })
  if (result.status !== 0) {
    process.exit(result.status ?? 1)
  }
}

run(['check'])
run(['test', '--no-run', '--lib'])
process.stdout.write('ethers-rs-mobile: typecheck (lib + tests) complete\n')