import { cloudTestWebOrigin } from './test-utils/cloudTestWebOrigin'
import { runCloudFunctionsParityHttpProbes } from './test-utils/cloudFunctionsParityProbes'

/**
 * Wrangler + backend closed-loop smoke — same contract as `yarn verify:cloud-functions-parity`
 * and the `cloud-functions-parity` job in local-production-parity CI.
 */
describe('cloud functions production parity (smoke)', () => {
  it('should pass meta / OG / middleware / diagnostics HTTP probes', async () => {
    const summary = await runCloudFunctionsParityHttpProbes(cloudTestWebOrigin())
    if (!summary.ok) {
      throw new Error(summary.failures.join('\n'))
    }
    expect(summary.probes.length).toBeGreaterThan(0)
    expect(summary.ok).toBe(true)
  })
})
