import { unchecksumDismissedTokenWarningKeys } from 'uniswap/src/state/uniswapMigrations'

const VALID_ADDRESS_MIXED = '0x71C7656EC7ab88b098defB751B7401B5f6d8976F'
const VALID_ADDRESS_LOWER = VALID_ADDRESS_MIXED.toLowerCase()
const CHAIN_1 = 1
const CHAIN_137 = 137

describe('unchecksumDismissedTokenWarningKeys', () => {
  it('should return state unchanged when state is null', () => {
    expect(unchecksumDismissedTokenWarningKeys(null as unknown as object)).toBeNull()
  })

  it('should return state unchanged when state is undefined', () => {
    expect(unchecksumDismissedTokenWarningKeys(undefined as unknown as object)).toBeUndefined()
  })

  it('should return state unchanged when state.tokens is missing', () => {
    const state = { other: 'slice' }
    expect(unchecksumDismissedTokenWarningKeys(state)).toEqual(state)
  })

  it('should return state unchanged when state.tokens.dismissedTokenWarnings is missing', () => {
    const state = { tokens: { someOtherKey: true } }
    expect(unchecksumDismissedTokenWarningKeys(state)).toEqual(state)
  })

  it('should normalize mixed-case address keys to lowercase in dismissedTokenWarnings', () => {
    const state = {
      tokens: {
        dismissedTokenWarnings: {
          [CHAIN_1]: {
            [VALID_ADDRESS_MIXED]: true,
          },
        },
      },
    }
    const result = unchecksumDismissedTokenWarningKeys(state)
    expect(result).not.toBe(state)
    expect(result?.tokens?.dismissedTokenWarnings?.[CHAIN_1]).toEqual({
      [VALID_ADDRESS_LOWER]: true,
    })
  })

  it('should preserve warning values when normalizing addresses', () => {
    const warningPayload = { dismissedAt: 12345 }
    const state = {
      tokens: {
        dismissedTokenWarnings: {
          [CHAIN_1]: {
            [VALID_ADDRESS_MIXED]: warningPayload,
          },
        },
      },
    }
    const result = unchecksumDismissedTokenWarningKeys(state)
    expect(result?.tokens?.dismissedTokenWarnings?.[CHAIN_1]?.[VALID_ADDRESS_LOWER]).toEqual(
      warningPayload,
    )
  })

  it('should handle multiple chains', () => {
    const address2 = '0xAbCdEf1234567890aBcDeF1234567890AbCdEf12'
    const state = {
      tokens: {
        dismissedTokenWarnings: {
          [CHAIN_1]: { [VALID_ADDRESS_MIXED]: true },
          [CHAIN_137]: { [address2]: true },
        },
      },
    }
    const result = unchecksumDismissedTokenWarningKeys(state)
    expect(result?.tokens?.dismissedTokenWarnings?.[CHAIN_1]?.[VALID_ADDRESS_LOWER]).toBe(true)
    expect(result?.tokens?.dismissedTokenWarnings?.[CHAIN_137]?.[address2.toLowerCase()]).toBe(true)
  })

  it('should skip invalid addresses and not add them to the result', () => {
    const invalidAddress = 'not-an-address'
    const state = {
      tokens: {
        dismissedTokenWarnings: {
          [CHAIN_1]: {
            [VALID_ADDRESS_MIXED]: true,
            [invalidAddress]: true,
          },
        },
      },
    }
    const result = unchecksumDismissedTokenWarningKeys(state)
    const chainWarnings = result?.tokens?.dismissedTokenWarnings?.[CHAIN_1] as Record<
      string,
      unknown
    >
    expect(chainWarnings?.[VALID_ADDRESS_LOWER]).toBe(true)
    expect(Object.keys(chainWarnings ?? {})).not.toContain(invalidAddress)
    expect(Object.keys(chainWarnings ?? {})).toHaveLength(1)
  })

  it('should not mutate other state slices', () => {
    const state = {
      tokens: {
        dismissedTokenWarnings: {
          [CHAIN_1]: { [VALID_ADDRESS_MIXED]: true },
        },
      },
      portfolio: { someKey: 'unchanged' },
    }
    const result = unchecksumDismissedTokenWarningKeys(state)
    expect(result?.portfolio).toEqual({ someKey: 'unchanged' })
  })

  it('should leave other tokens slice keys unchanged', () => {
    const state = {
      tokens: {
        dismissedTokenWarnings: {
          [CHAIN_1]: { [VALID_ADDRESS_MIXED]: true },
        },
        customLists: {},
      },
    }
    const result = unchecksumDismissedTokenWarningKeys(state)
    expect(result?.tokens?.customLists).toEqual({})
  })
})
