import { Chain } from 'uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks'

import { usePortfolioValueModifiers } from 'uniswap/src/features/dataApi/portfolioValueModifiers'
import { UserSettingsState, initialUserSettingsState } from 'uniswap/src/features/settings/slice'
import {
  CurrencyIdToVisibility,
  VisibilityState,
  initialVisibilityState,
} from 'uniswap/src/features/visibility/slice'
import {
  SAMPLE_CURRENCY_ID_1,
  SAMPLE_CURRENCY_ID_2,
  SAMPLE_SEED_ADDRESS_1,
  SAMPLE_SEED_ADDRESS_2,
} from 'uniswap/src/test/fixtures'
import { renderHook } from 'uniswap/src/test/test-utils'

function mockUserSettingsState(overrideSettings?: Partial<UserSettingsState>): UserSettingsState {
  return {
    ...initialUserSettingsState,
    ...overrideSettings,
  }
}

function mockVisibilityState(overrideTokensVisibility?: CurrencyIdToVisibility): VisibilityState {
  return {
    ...initialVisibilityState,
    tokens: {
      ...initialVisibilityState.tokens,
      ...overrideTokensVisibility,
    },
  }
}

describe(usePortfolioValueModifiers, () => {
  const sharedModifier = {
    tokenIncludeOverrides: [],
    tokenExcludeOverrides: [],
    includeSmallBalances: false,
    includeSpamTokens: false,
  }

  it('should return undefined when no address is passed', () => {
    const { result } = renderHook(() => usePortfolioValueModifiers())

    expect(result.current).toEqual(undefined)
  })

  it('should return a single modifier for a single address', () => {
    const { result } = renderHook(() => usePortfolioValueModifiers(SAMPLE_SEED_ADDRESS_1))

    expect(result.current).toEqual([{ ...sharedModifier, ownerAddress: SAMPLE_SEED_ADDRESS_1 }])
  })

  it('should return modifiers for multiple addresses', () => {
    const { result } = renderHook(() =>
      usePortfolioValueModifiers([SAMPLE_SEED_ADDRESS_1, SAMPLE_SEED_ADDRESS_2]),
    )

    expect(result.current).toEqual([
      { ...sharedModifier, ownerAddress: SAMPLE_SEED_ADDRESS_1 },
      { ...sharedModifier, ownerAddress: SAMPLE_SEED_ADDRESS_2 },
    ])
  })

  it('should set includeSmallBalances true when hideSmallBalances setting is false', () => {
    const { result } = renderHook(
      () => usePortfolioValueModifiers([SAMPLE_SEED_ADDRESS_1, SAMPLE_SEED_ADDRESS_2]),
      {
        preloadedState: { userSettings: mockUserSettingsState({ hideSmallBalances: false }) },
      },
    )

    expect(result.current).toEqual([
      { ...sharedModifier, ownerAddress: SAMPLE_SEED_ADDRESS_1, includeSmallBalances: true },
      { ...sharedModifier, ownerAddress: SAMPLE_SEED_ADDRESS_2, includeSmallBalances: true },
    ])
  })

  it('should set includeSmallBalances false when hideSmallBalances setting is true', () => {
    const { result } = renderHook(
      () => usePortfolioValueModifiers([SAMPLE_SEED_ADDRESS_1, SAMPLE_SEED_ADDRESS_2]),
      {
        preloadedState: { userSettings: mockUserSettingsState({ hideSmallBalances: true }) },
      },
    )

    expect(result.current).toEqual([
      { ...sharedModifier, ownerAddress: SAMPLE_SEED_ADDRESS_1, includeSmallBalances: false },
      { ...sharedModifier, ownerAddress: SAMPLE_SEED_ADDRESS_2, includeSmallBalances: false },
    ])
  })

  it('should set includeSpamTokens true when hideSpamTokens setting is false', () => {
    const { result } = renderHook(
      () => usePortfolioValueModifiers([SAMPLE_SEED_ADDRESS_1, SAMPLE_SEED_ADDRESS_2]),
      {
        preloadedState: { userSettings: mockUserSettingsState({ hideSpamTokens: false }) },
      },
    )

    expect(result.current).toEqual([
      { ...sharedModifier, ownerAddress: SAMPLE_SEED_ADDRESS_1, includeSpamTokens: true },
      { ...sharedModifier, ownerAddress: SAMPLE_SEED_ADDRESS_2, includeSpamTokens: true },
    ])
  })

  it('should set includeSpamTokens false when hideSpamTokens setting is true', () => {
    const { result } = renderHook(
      () => usePortfolioValueModifiers([SAMPLE_SEED_ADDRESS_1, SAMPLE_SEED_ADDRESS_2]),
      {
        preloadedState: { userSettings: mockUserSettingsState({ hideSpamTokens: true }) },
      },
    )

    expect(result.current).toEqual([
      { ...sharedModifier, ownerAddress: SAMPLE_SEED_ADDRESS_1, includeSpamTokens: false },
      { ...sharedModifier, ownerAddress: SAMPLE_SEED_ADDRESS_2, includeSpamTokens: false },
    ])
  })

  it('should return empty token overrides when visibility has no per-token settings', () => {
    const { result } = renderHook(() => usePortfolioValueModifiers(SAMPLE_SEED_ADDRESS_1), {
      preloadedState: { visibility: mockVisibilityState() },
    })

    expect(result.current).toEqual([
      {
        ...sharedModifier,
        ownerAddress: SAMPLE_SEED_ADDRESS_1,
        tokenIncludeOverrides: [],
        tokenExcludeOverrides: [],
      },
    ])
  })

  it('should apply token visibility overrides from Redux', () => {
    const { result } = renderHook(() => usePortfolioValueModifiers(SAMPLE_SEED_ADDRESS_1), {
      preloadedState: {
        visibility: mockVisibilityState({
          [SAMPLE_CURRENCY_ID_1]: { isVisible: true },
          [SAMPLE_CURRENCY_ID_2]: { isVisible: false },
        }),
      },
    })

    expect(result.current).toEqual([
      {
        ...sharedModifier,
        ownerAddress: SAMPLE_SEED_ADDRESS_1,
        tokenIncludeOverrides: [
          {
            chain: Chain.Ethereum,
            address: SAMPLE_CURRENCY_ID_1.replace('1-', '').toLowerCase() as Address,
          },
        ],
        tokenExcludeOverrides: [
          {
            chain: Chain.Ethereum,
            address: SAMPLE_CURRENCY_ID_2.replace('1-', '').toLowerCase() as Address,
          },
        ],
      },
    ])
  })

  it('should apply the same token overrides for each address when multiple addresses are passed', () => {
    const { result } = renderHook(
      () => usePortfolioValueModifiers([SAMPLE_SEED_ADDRESS_1, SAMPLE_SEED_ADDRESS_2]),
      {
        preloadedState: {
          visibility: mockVisibilityState({
            [SAMPLE_CURRENCY_ID_1]: { isVisible: false },
            [SAMPLE_CURRENCY_ID_2]: { isVisible: true },
          }),
        },
      },
    )

    const expectedModifier = {
      ...sharedModifier,
      tokenIncludeOverrides: [
        {
          chain: Chain.Ethereum,
          address: SAMPLE_CURRENCY_ID_2.replace('1-', '').toLowerCase() as Address,
        },
      ],
      tokenExcludeOverrides: [
        {
          chain: Chain.Ethereum,
          address: SAMPLE_CURRENCY_ID_1.replace('1-', '').toLowerCase() as Address,
        },
      ],
    }

    expect(result.current).toEqual([
      { ...expectedModifier, ownerAddress: SAMPLE_SEED_ADDRESS_1 },
      { ...expectedModifier, ownerAddress: SAMPLE_SEED_ADDRESS_2 },
    ])
  })
})
