import {
  installWalletConnectDevUnhandledRejectionFilter,
  isBenignWalletConnectDevRejection,
  resetWalletConnectDevRejectionFilterForTests,
} from 'sideEffects.walletConnectDevRejectionFilter'

const envRecord = process.env as Record<string, string | undefined>

describe('isBenignWalletConnectDevRejection', () => {
  it('should treat Force close delete origin as benign', () => {
    expect(
      isBenignWalletConnectDevRejection('Connection is closing because of: Force close delete origin'),
    ).toBe(true)
  })

  it('should treat Proposal expired as benign', () => {
    expect(isBenignWalletConnectDevRejection('Proposal expired')).toBe(true)
  })

  it('should treat Request expired as benign', () => {
    expect(isBenignWalletConnectDevRejection('Request expired. Please try again.')).toBe(true)
  })

  it('should treat Connection request reset as benign', () => {
    expect(isBenignWalletConnectDevRejection('Connection request reset. Please try again.')).toBe(
      true,
    )
  })

  it('should not treat arbitrary connection closing messages as benign', () => {
    expect(
      isBenignWalletConnectDevRejection('Connection is closing because of: internal error'),
    ).toBe(false)
  })

  it('should not swallow unrelated errors', () => {
    expect(isBenignWalletConnectDevRejection('TypeError: Cannot read properties of undefined')).toBe(
      false,
    )
  })
})

describe('installWalletConnectDevUnhandledRejectionFilter', () => {
  let savedNodeEnv: string | undefined

  beforeEach(() => {
    savedNodeEnv = envRecord.NODE_ENV
    envRecord.NODE_ENV = 'development'
    resetWalletConnectDevRejectionFilterForTests()
  })

  afterEach(() => {
    envRecord.NODE_ENV = savedNodeEnv
    resetWalletConnectDevRejectionFilterForTests()
  })

  it('should register unhandledrejection listener only once when called twice', () => {
    const spy = jest.spyOn(window, 'addEventListener')
    installWalletConnectDevUnhandledRejectionFilter()
    installWalletConnectDevUnhandledRejectionFilter()
    const rejectionListeners = spy.mock.calls.filter((c) => c[0] === 'unhandledrejection')
    expect(rejectionListeners).toHaveLength(1)
    spy.mockRestore()
  })
})
