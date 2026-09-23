import { GetCapabilitiesStatus } from 'state/walletCapabilities/types'
import {
  buildWalletCapabilitiesDiagnosticE2eContext,
  publishWalletCapabilitiesSupported,
  publishWalletCapabilitiesUnsupported,
  readWalletCapabilitiesDiagnostic,
} from 'state/walletCapabilities/lib/walletCapabilitiesDiagnostics'

describe('walletCapabilitiesDiagnostics', () => {
  beforeEach(() => {
    publishWalletCapabilitiesUnsupported({ reason: 'unsupported', durationMs: 0 })
  })

  it('should publish Supported snapshot readable from window hook shape', () => {
    publishWalletCapabilitiesSupported({
      byChain: {
        '0x1': { atomic: { status: 'supported' } },
      },
      durationMs: 12,
      atomicSupportedChainIds: ['0x1'],
    })
    const snap = readWalletCapabilitiesDiagnostic()
    expect(snap?.getCapabilitiesStatus).toBe(GetCapabilitiesStatus.Supported)
    expect(snap?.atomicSupportedChainIds).toEqual(['0x1'])
    expect(buildWalletCapabilitiesDiagnosticE2eContext(snap!)).toMatchObject({
      getCapabilitiesStatus: GetCapabilitiesStatus.Supported,
      lastOutcome: 'supported',
      durationMs: 12,
    })
  })

  it('should publish timeout as Unsupported with timeout outcome', () => {
    publishWalletCapabilitiesUnsupported({ reason: 'timeout', durationMs: 5000 })
    const snap = readWalletCapabilitiesDiagnostic()
    expect(snap?.getCapabilitiesStatus).toBe(GetCapabilitiesStatus.Unsupported)
    expect(snap?.lastOutcome).toBe('timeout')
  })
})
