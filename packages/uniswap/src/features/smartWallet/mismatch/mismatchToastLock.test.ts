import {
  isMismatchToastShowScheduled,
  markMismatchToastShowScheduled,
  resetMismatchToastShowLock,
} from 'uniswap/src/features/smartWallet/mismatch/mismatchToastLock'

describe('mismatchToastLock', () => {
  afterEach(() => {
    resetMismatchToastShowLock()
  })

  it('should start unset and mark/reset synchronously', () => {
    expect(isMismatchToastShowScheduled()).toBe(false)
    markMismatchToastShowScheduled()
    expect(isMismatchToastShowScheduled()).toBe(true)
    resetMismatchToastShowLock()
    expect(isMismatchToastShowScheduled()).toBe(false)
  })
})
