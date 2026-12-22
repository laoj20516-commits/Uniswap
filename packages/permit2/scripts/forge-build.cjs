const { runForge } = require('./forge-runner.cjs')

const withSizes = process.argv.includes('--sizes')
const skipTest = process.argv.includes('--skip-test')

const args = ['build']
if (skipTest) {
  args.push('--skip', 'test')
}
if (withSizes) {
  args.push('--sizes')
}

const label = [
  skipTest ? ' --skip test' : '',
  withSizes ? ' --sizes' : '',
].join('')

runForge({
  args,
  logFile: withSizes ? '.forge-build-sizes.log' : skipTest ? '.forge-typecheck-contracts.log' : '.forge-build.log',
  successMessage: `permit2: forge build${label} complete`,
})
