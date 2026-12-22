const path = require('path')
const { spawnSync } = require('child_process')

const pkgDir = path.resolve(__dirname, '..')
const isWin = process.platform === 'win32'
// Windows: spawnSync('yarn.cmd') without shell → EINVAL (empty exit 1). Use shell like UR run-test-all.
const yarn = isWin ? 'yarn.cmd' : 'yarn'

for (const script of ['build', 'test:unit', 'test:lint', 'test:interop', 'test:forge']) {
  const result = spawnSync(yarn, [script], {
    cwd: pkgDir,
    stdio: 'inherit',
    env: process.env,
    shell: isWin,
  })
  if (result.error) {
    console.error(`permit2-sdk test:all: failed to start yarn ${script}:`, result.error.message)
    process.exit(1)
  }
  if (result.status !== 0) {
    process.exit(result.status ?? 1)
  }
}

process.stdout.write('permit2-sdk: all tests complete\n')
