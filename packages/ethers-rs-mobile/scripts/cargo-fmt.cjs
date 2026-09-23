/**
 * cargo fmt via nightly rustfmt — matches official ethers-rs rustfmt.toml
 * (imports_granularity, wrap_comments, etc. require nightly).
 * Pass --check for lint; omit for lint:fix.
 */
const { spawnSync } = require('child_process')
const fs = require('fs')
const os = require('os')
const path = require('path')

const packageRoot = path.join(__dirname, '..')
const extra = process.argv.slice(2)

function resolveCargoNightly() {
  const fromPath = spawnSync('cargo', ['+nightly', '--version'], {
    encoding: 'utf8',
    shell: process.platform === 'win32',
  })
  if (fromPath.status === 0) return { bin: 'cargo', prefix: ['+nightly'] }

  const cargoBin = path.join(
    os.homedir(),
    '.cargo',
    'bin',
    process.platform === 'win32' ? 'cargo.exe' : 'cargo',
  )
  if (fs.existsSync(cargoBin)) return { bin: cargoBin, prefix: ['+nightly'] }
  throw new Error('cargo not found; install Rust and `rustup toolchain install nightly` with rustfmt')
}

const { bin, prefix } = resolveCargoNightly()
const result = spawnSync(bin, [...prefix, 'fmt', '--', ...extra], {
  cwd: packageRoot,
  stdio: 'inherit',
  env: process.env,
})
process.exit(result.status ?? 1)