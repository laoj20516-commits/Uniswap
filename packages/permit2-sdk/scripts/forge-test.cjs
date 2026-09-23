const { runForge } = require('./forge-runner.cjs')

// Upstream closed-loop suite only (Uniswap/sdks permit2-sdk/test/Permit2.t.sol).
runForge({
  args: ['test', '--match-path', 'test/Permit2.t.sol', '--via-ir', '--optimize'],
  logFile: '.forge-test.log',
  successMessage: 'permit2-sdk: forge test complete',
})
