import { Currency } from '@uniswap/sdk-core'
import type {
  LegacyTokenOptionItemProps,
  TokenOptionItemProps,
} from 'uniswap/src/components/lists/items/tokens/TokenOptionItem'
import { OnchainItemListOptionType, TokenOption } from 'uniswap/src/components/lists/items/types'
import { OnchainItemSectionName } from 'uniswap/src/components/lists/OnchainItemList/types'
import { TokenSelectorList } from 'uniswap/src/components/TokenSelector/TokenSelectorList'
import { DAI } from 'uniswap/src/constants/tokens'
import { FeatureFlags } from 'uniswap/src/features/gating/flags'
import { useFeatureFlag } from 'uniswap/src/features/gating/hooks'
import { render } from 'uniswap/src/test/test-utils'
import { currencyId } from 'uniswap/src/utils/currencyId'

/** Same union as `TokenOptionItem` router (`isLegacyTokenOptionItemProps` uses `'balance' in props`). */
type CapturedTokenOptionItemProps = TokenOptionItemProps | LegacyTokenOptionItemProps

const mockTokenOptionItem = jest.fn((_props: CapturedTokenOptionItemProps): null => null)

jest.mock('uniswap/src/features/gating/hooks', () => ({
  useFeatureFlag: jest.fn(),
}))
jest.mock('uniswap/src/components/lists/items/tokens/TokenOptionItem', () => ({
  TokenOptionItem: (props: CapturedTokenOptionItemProps): null => {
    mockTokenOptionItem(props)
    return null
  },
  TokenContextMenuVariant: { TokenSelector: 'tokenSelector', Search: 'search' },
}))
jest.mock('uniswap/src/components/lists/SelectorBaseList', () => ({
  SelectorBaseList: ({
    renderItem,
    sections,
  }: {
    renderItem: (info: {
      item: TokenOption
      section: { sectionKey: OnchainItemSectionName }
      index: number
      expanded?: boolean
    }) => JSX.Element
    sections?: { sectionKey: OnchainItemSectionName; data: TokenOption[] }[]
  }): JSX.Element | null => {
    const section = sections?.[0]
    const item = section?.data?.[0]
    if (!item) {
      return null
    }
    return renderItem({ item, section, index: 0, expanded: false })
  },
}))
jest.mock('uniswap/src/features/language/LocalizationContext', () => ({
  useLocalizationContext: (): {
    convertFiatAmountFormatted: (value: number | null | undefined) => string
    formatNumberOrString: () => string
  } => ({
    convertFiatAmountFormatted: (value: number | null | undefined): string => `$${value ?? 0}`,
    formatNumberOrString: (): string => '1',
  }),
}))
jest.mock('uniswap/src/features/chains/hooks/useEnabledChains', () => ({
  useEnabledChains: (): { isTestnetModeEnabled: boolean } => ({
    isTestnetModeEnabled: false,
  }),
}))
jest.mock('uniswap/src/features/tokens/slice/hooks', () => ({
  useDismissedTokenWarnings: (): { tokenWarningDismissed: boolean } => ({
    tokenWarningDismissed: false,
  }),
}))
jest.mock('utilities/src/logger/usePerformanceLogger', () => ({
  usePerformanceLogger: jest.fn(),
}))

const mockUseFeatureFlag = useFeatureFlag as jest.Mock

function tokenOption(currency: Currency, quantity = 1): TokenOption {
  return {
    type: OnchainItemListOptionType.Token,
    currencyInfo: {
      currency,
      currencyId: currencyId(currency),
      logoUrl: null,
      safetyInfo: null,
    },
    quantity,
    balanceUSD: 100,
  }
}

const noopOnSelect = jest.fn()

function getCapturedTokenOptionItemProps(): CapturedTokenOptionItemProps {
  expect(mockTokenOptionItem).toHaveBeenCalled()
  const props = mockTokenOptionItem.mock.calls[0]?.[0]
  if (props === undefined) {
    throw new Error('TokenOptionItem mock was not called with props')
  }
  return props
}

function assertLegacyTokenOptionItemProps(
  props: CapturedTokenOptionItemProps,
): asserts props is LegacyTokenOptionItemProps {
  if (!('balance' in props)) {
    throw new Error('expected legacy TokenOptionItem props (balance field)')
  }
}

function assertRevampTokenOptionItemProps(
  props: CapturedTokenOptionItemProps,
): asserts props is TokenOptionItemProps {
  if ('balance' in props) {
    throw new Error('expected revamp TokenOptionItem props (no balance field)')
  }
}

describe('TokenSelectorList', () => {
  beforeEach(() => {
    jest.clearAllMocks()
  })

  it('should pass legacy balance props when search revamp is disabled', async () => {
    mockUseFeatureFlag.mockReturnValue(false)

    await render(
      <TokenSelectorList
        showTokenWarnings={false}
        sections={[
          {
            sectionKey: OnchainItemSectionName.SearchResults,
            data: [tokenOption(DAI)],
          },
        ]}
        onSelectCurrency={noopOnSelect}
      />,
    )

    const props = getCapturedTokenOptionItemProps()
    assertLegacyTokenOptionItemProps(props)
    expect(props.balance).toEqual(expect.any(String))
    expect(props.quantity).toBe(1)
    expect(props.showWarnings).toBe(false)
    expect(props.tokenWarningDismissed).toBe(false)
  })

  it('should use rightElement for balances when search revamp is enabled', async () => {
    mockUseFeatureFlag.mockImplementation(
      (flag: FeatureFlags) => flag === FeatureFlags.SearchRevamp,
    )

    await render(
      <TokenSelectorList
        showTokenWarnings={false}
        sections={[
          {
            sectionKey: OnchainItemSectionName.SearchResults,
            data: [tokenOption(DAI)],
          },
        ]}
        onSelectCurrency={noopOnSelect}
      />,
    )

    const props = getCapturedTokenOptionItemProps()
    assertRevampTokenOptionItemProps(props)
    expect(props.rightElement).toBeDefined()
    expect(props.contextMenuVariant).toBe('tokenSelector')
  })
})
