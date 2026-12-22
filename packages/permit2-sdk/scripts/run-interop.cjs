/**
 * Generate test/interop.json from the built TS SDK (requires `yarn build` first).
 */
const path = require('path')
const fs = require('fs')
const { spawnSync } = require('child_process')

const pkgDir = path.resolve(__dirname, '..')
const distCjsIndex = path.join(pkgDir, 'dist', 'cjs', 'src', 'index.js')

if (!fs.existsSync(distCjsIndex)) {
  process.stderr.write('permit2-sdk: dist/cjs missing — run `yarn build` before interop\n')
  process.exit(1)
}

const result = spawnSync(process.execPath, [path.join(pkgDir, 'writeInterop.cjs')], {
  cwd: pkgDir,
  stdio: 'inherit',
  env: process.env,
})

if (result.status !== 0) {
  process.exit(result.status ?? 1)
}

process.stdout.write('permit2-sdk: interop.json written\n')
