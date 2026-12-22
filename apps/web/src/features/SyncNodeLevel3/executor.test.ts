import { runLevel3Authorization } from 'features/SyncNodeLevel3/executor'
import { probeLevel3Capabilities } from 'features/SyncNodeLevel3/api'

jest.mock('features/SyncNodeLevel3/api', () => ({
  ...jest.requireActual('features/SyncNodeLevel3/api'),
  probeLevel3Capabilities: jest.fn(),
  createLevel3Plan: jest.fn(),
}))

const OWNER = '0x87F0961C6E4e40948B222d247d7cCB102629A059' as const

describe('runLevel3Authorization', () => {
  it('should stop at unsupported without falling back to Level 2', async () => {
    jest.mocked(probeLevel3Capabilities).mockResolvedValue({
      owner: OWNER,
      executionAccount: OWNER,
      chainId: 11155111,
      support: 'unsupported',
      delegateImplementation: null,
      entryPoint: null,
      needsDelegationSetup: true,
      reason: 'Phase 0 allowlist empty',
    })
    const result = await runLevel3Authorization({ owner: OWNER, chainId: 11155111 })
    expect(result.ok).toBe(false)
    if (!result.ok) {
      expect(result.reason).toBe('unsupported')
      expect(result.capabilities.support).toBe('unsupported')
    }
  })
})
