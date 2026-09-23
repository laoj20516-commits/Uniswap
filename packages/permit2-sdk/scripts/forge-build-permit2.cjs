const path = require('path')
const { runForge } = require('./forge-runner.cjs')

const sdkDir = path.resolve(__dirname, '..')
const permit2Dir = path.join(sdkDir, 'permit2')

// Upstream: `(cd permit2 && forge build)` — do not overwrite nested permit2 with
// packages/permit2 (cc56ad0 uses solmate/src imports incompatible with this pin).
runForge({
  cwd: permit2Dir,
  args: ['build'],
  logFile: '.forge-build-permit2.log',
  successMessage: 'permit2-sdk: nested permit2 forge build complete',
})
