const path = require('path')
const { spawnSync } = require('child_process')

const pkgDir = path.resolve(__dirname, '..')
const yarn = process.platform === 'win32' ? 'yarn.cmd' : 'yarn'

for (const script of ['build', 'test:unit', 'test:lint', 'test:interop', 'test:forge']) {
  const result = spawnSync(yarn, [script], { cwd: pkgDir, stdio: 'inherit', env: process.env })
  if (result.status !== 0) {
    process.exit(result.status ?? 1)
  }
}

process.stdout.write('permit2-sdk: all tests complete\n')
