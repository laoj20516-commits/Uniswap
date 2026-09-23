import 'test-utils/tokens/mocks'

import { CurrencyAmount } from '@uniswap/sdk-core'
import { Pair } from '@laotl5342/v2-sdk'
import LpSwapCurrencyInputPanel from 'components/CurrencyInputPanel/LpSwapCurrencyInputPanel'
import { currencySelectorTestId } from 'components/CurrencyInputPanel/utils'
import { useAccount } from 'hooks/useAccount'
import { screen } from 'test-utils/render'
import { renderAndFlush } from 'test-utils/renderAndFlush'
import { createMockAppAccountDisconnected } from 'test-utils/appAccountTestDoubles'
import { DAI, WETH } from 'uniswap/src/test/fixtures'
import { UniverseChainId } from 'uniswap/src/features/chains/types'
import { CurrencyField } from 'uniswap/src/types/currency'

jest.mock('hooks/useAccount', () => ({
  useAccount: jest.fn(),
}))

jest.mock('state/multichain/useMultichainContext', () => ({
  useMultichainContext: () => ({
    chainId: UniverseChainId.Mainnet,
    isUserSelectedToken: false,
  }),
}))

jest.mock('state/connection/hooks', () => ({
  useCurrencyBalance: jest.fn(() => undefined),
}))

jest.mock('components/SearchModal/CurrencySearchModal', () => ({
  __esModule: true,
  default: () => null,
}))

jest.mock('graphql/data/apollo/AdaptiveTokenBalancesProvider', () => ({
  ...jest.requireActual<typeof import('graphql/data/apollo/AdaptiveTokenBalancesProvider')>(
    'graphql/data/apollo/AdaptiveTokenBalancesProvider',
  ),
  PrefetchBalancesWrapper: ({ children }: { children: React.ReactNode }) => children,
}))

jest.mock('components/Tooltip', () => ({
  MouseoverTooltip: ({ children }: { children: React.ReactNode }) => children,
}))

jest.mock('components/Logo/DoubleLogo', () => ({
  DoubleCurrencyLogo: () => <div data-testid="double-currency-logo" />,
}))

jest.mock('components/Logo/CurrencyLogo', () => ({
  __esModule: true,
  default: () => <div data-testid="currency-logo" />,
}))

jest.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key }),
  Trans: ({ i18nKey }: { i18nKey?: string }) => i18nKey ?? null,
}))

const useAccountMock = jest.mocked(useAccount)

const mockV2Pair = new Pair(
  CurrencyAmount.fromRawAmount(WETH, '1000000000000000000'),
  CurrencyAmount.fromRawAmount(DAI, '2000000000'),
)

describe('LpSwapCurrencyInputPanel', () => {
  beforeEach(() => {
    useAccountMock.mockReturnValue(createMockAppAccountDisconnected())
  })

  it('should mount via buildLpPairSwapCurrencyInputPanelProps contract', async () => {
    await renderAndFlush(
      <LpSwapCurrencyInputPanel
        pair={mockV2Pair}
        sectionId="lp-currency-panel"
        id="lp-currency-input"
        value=""
        onUserInput={jest.fn()}
        currencyField={CurrencyField.INPUT}
        label="LP"
      />,
    )
    expect(
      screen.getByTestId(currencySelectorTestId(mockV2Pair, mockV2Pair.liquidityToken)),
    ).toBeInTheDocument()
  })
})
