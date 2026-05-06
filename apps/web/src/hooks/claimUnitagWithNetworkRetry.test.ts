import {
  type ClaimUnitagInvoke,
  claimUnitagWithNetworkRetry,
  UNITAG_CLAIM_MAX_ATTEMPTS,
} from 'hooks/claimUnitagWithNetworkRetry'
import type { SignMessageFunc } from 'uniswap/src/data/utils'
import { UnitagErrorCodes } from 'uniswap/src/features/unitags/types'
import { getLogger } from 'utilities/src/logger/logger'
import { sleep } from 'utilities/src/time/timing'
import { mocked } from 'test-utils/mocked'

jest.mock('utilities/src/time/timing', () => ({
  sleep: jest.fn().mockResolvedValue(undefined),
}))

const baseClaim = { address: '0x0000000000000000000000000000000000000001', username: 'testuser' }
const baseContext = { source: 'onboarding' as const, hasENSAddress: false }
const walletAddress = '0x0000000000000000000000000000000000000001'

function buildArgs(signMessage?: SignMessageFunc) {
  return [baseClaim, baseContext, walletAddress, signMessage] as Parameters<ClaimUnitagInvoke>
}

describe('claimUnitagWithNetworkRetry', () => {
  beforeEach(() => {
    jest.clearAllMocks()
  })

  it('should return success without retry when claim succeeds on first attempt', async () => {
    const claim = jest.fn().mockResolvedValue({ claimError: undefined, retryable: false })

    const result = await claimUnitagWithNetworkRetry(claim as ClaimUnitagInvoke, buildArgs())

    expect(result.claimError).toBeUndefined()
    expect(claim).toHaveBeenCalledTimes(1)
    expect(mocked(sleep)).not.toHaveBeenCalled()
  })

  it('should not retry when result is non-retryable (API error code)', async () => {
    const claim = jest
      .fn()
      .mockResolvedValue({
        claimError: 'unavailable',
        errorCode: UnitagErrorCodes.UnitagNotAvailable,
        retryable: false,
      })

    const result = await claimUnitagWithNetworkRetry(claim as ClaimUnitagInvoke, buildArgs())

    expect(claim).toHaveBeenCalledTimes(1)
    expect(result.errorCode).toBe(UnitagErrorCodes.UnitagNotAvailable)
    expect(mocked(sleep)).not.toHaveBeenCalled()
  })

  it('should retry up to max attempts when retryable then stop', async () => {
    const warnSpy = jest.spyOn(getLogger(), 'warn').mockImplementation()
    const claim = jest.fn().mockResolvedValue({ claimError: 'network', retryable: true })

    const result = await claimUnitagWithNetworkRetry(claim as ClaimUnitagInvoke, buildArgs())

    expect(claim).toHaveBeenCalledTimes(UNITAG_CLAIM_MAX_ATTEMPTS)
    expect(result.claimError).toBe('network')
    expect(mocked(sleep)).toHaveBeenCalledTimes(UNITAG_CLAIM_MAX_ATTEMPTS - 1)
    expect(warnSpy).toHaveBeenCalledTimes(UNITAG_CLAIM_MAX_ATTEMPTS - 1)
    warnSpy.mockRestore()
  })

  it('should succeed after retryable failures without exceeding max attempts', async () => {
    const warnSpy = jest.spyOn(getLogger(), 'warn').mockImplementation()
    const claim = jest
      .fn()
      .mockResolvedValueOnce({ claimError: 'transient', retryable: true })
      .mockResolvedValueOnce({ claimError: undefined, retryable: false })

    const result = await claimUnitagWithNetworkRetry(claim as ClaimUnitagInvoke, buildArgs())

    expect(claim).toHaveBeenCalledTimes(2)
    expect(result.claimError).toBeUndefined()
    expect(mocked(sleep)).toHaveBeenCalledTimes(1)
    expect(warnSpy).toHaveBeenCalledTimes(1)
    warnSpy.mockRestore()
  })

  it('should invoke signMessage once per claim attempt when claim uses it', async () => {
    const signMessage = jest.fn(async () => '0xsig')
    let attempt = 0
    const claim = jest.fn(async (_c, _ctx, _addr, sm) => {
      if (sm) {
        await sm('msg')
      }
      attempt += 1
      if (attempt < 3) {
        return { claimError: 'retry', retryable: true }
      }
      return { claimError: undefined, retryable: false }
    }) as ClaimUnitagInvoke

    jest.spyOn(getLogger(), 'warn').mockImplementation()

    await claimUnitagWithNetworkRetry(claim, buildArgs(signMessage))

    expect(signMessage).toHaveBeenCalledTimes(3)
    expect(claim).toHaveBeenCalledTimes(3)
  })
})
