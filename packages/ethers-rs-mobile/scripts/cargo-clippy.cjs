/**
 * cargo clippy on the library crate (WASM production surface).
 * Deny warnings to match monorepo lint --max-warnings=0.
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
  const cargoBin = path.join(
    os.homedir(),
    '.cargo',
    'bin',
    process.platform === 'win32' ? 'cargo.exe' : 'cargo',
  )
  if (fs.existsSync(cargoBin)) return cargoBin
  throw new Error('cargo not found on PATH or ~/.cargo/bin')
}

const cargo = resolveCargo()
const result = spawnSync(
  cargo,
  ['clippy', '--lib', '--', '-D', 'warnings'],
  {
    cwd: packageRoot,
    stdio: 'inherit',
    env: process.env,
  },
)
process.exit(result.status ?? 1)