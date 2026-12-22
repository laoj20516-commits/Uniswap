import { isPermit2MismatchDelegate } from 'uniswap/src/features/smartWallet/mismatch/permit2MismatchDelegates'

const mockGetDynamicConfigValue = jest.fn()

jest.mock('uniswap/src/features/gating/hooks', () => ({
  getDynamicConfigValue: (...args: unknown[]) => mockGetDynamicConfigValue(...args),
}))

// Alchemy SemiModularAccount7702 (MAv2), used by Robinhood Wallet
const ALCHEMY_MAV2_DELEGATE = '0x69007702764179f14f51cdce752f4f775d74e139'
// MetaMask's EIP7702StatelessDeleGator
const OTHER_DELEGATE = '0x63c0c19a282a1b52b07dd5a65b58948a07dae32b'

describe('isPermit2MismatchDelegate', () => {
  beforeEach(() => {
    mockGetDynamicConfigValue.mockImplementation(
      (_config: unknown, _key: unknown, defaultValue: string[]) => defaultValue,
    )
  })

  it('should match nothing with the empty default when config is not populated', () => {
    expect(isPermit2MismatchDelegate(ALCHEMY_MAV2_DELEGATE)).toBe(false)
    expect(isPermit2MismatchDelegate(OTHER_DELEGATE)).toBe(false)
    expect(isPermit2MismatchDelegate('' as Address)).toBe(false)
  })

  it('should match only delegates from the dynamic config', () => {
    mockGetDynamicConfigValue.mockReturnValue([ALCHEMY_MAV2_DELEGATE])
    expect(isPermit2MismatchDelegate(ALCHEMY_MAV2_DELEGATE)).toBe(true)
    expect(isPermit2MismatchDelegate(OTHER_DELEGATE)).toBe(false)
    expect(isPermit2MismatchDelegate('' as Address)).toBe(false)
  })

  it('should match case-insensitively', () => {
    mockGetDynamicConfigValue.mockReturnValue([ALCHEMY_MAV2_DELEGATE])
    expect(isPermit2MismatchDelegate(ALCHEMY_MAV2_DELEGATE.toUpperCase() as Address)).toBe(true)
  })

  it('should fail closed when the config value is not an address list', () => {
    mockGetDynamicConfigValue.mockReturnValue({ delegateAddresses: [ALCHEMY_MAV2_DELEGATE] })
    expect(isPermit2MismatchDelegate(ALCHEMY_MAV2_DELEGATE)).toBe(false)
  })
})
