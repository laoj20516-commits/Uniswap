import { fireEvent, screen } from '@testing-library/react-native'
import type { ComponentProps } from 'react'
import { PoolOptionItem } from 'uniswap/src/components/lists/items/pools/PoolOptionItem'
import { ProtocolVersion } from 'uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks'
import type { CurrencyInfo } from 'uniswap/src/features/dataApi/types'
import { UniverseChainId } from 'uniswap/src/features/chains/types'
import { LocalizationContextProvider } from 'uniswap/src/features/language/LocalizationContext'
import { benignSafetyInfo } from 'uniswap/src/test/fixtures'
import { USDC, WETH } from 'uniswap/src/test/fixtures/lib/sdk'
import { renderWithProviders } from 'uniswap/src/test/render'
import { currencyId } from 'uniswap/src/utils/currencyId'
import { shortenAddress } from 'utilities/src/addresses'

jest.mock('ui/src/components/UniversalImage/internal/PlainImage', () => ({
  ...jest.requireActual('ui/src/components/UniversalImage/internal/PlainImage.native'),
}))

const TOKEN0_INFO: CurrencyInfo = {
  currency: USDC,
  currencyId: currencyId(USDC),
  logoUrl: null,
  safetyInfo: benignSafetyInfo,
  isSpam: false,
}

const TOKEN1_INFO: CurrencyInfo = {
  currency: WETH,
  currencyId: currencyId(WETH),
  logoUrl: null,
  safetyInfo: benignSafetyInfo,
  isSpam: false,
}

describe('PoolOptionItem', () => {
  const poolId = '0x2E1b342132A67Ea578e4E3B814bae2107dc254CC'

  function renderPoolRow(
    overrides?: Partial<ComponentProps<typeof PoolOptionItem>>,
    onPress: jest.Mock = jest.fn(),
  ): jest.Mock {
    renderWithProviders(
      <LocalizationContextProvider>
        <PoolOptionItem
          token0CurrencyInfo={TOKEN0_INFO}
          token1CurrencyInfo={TOKEN1_INFO}
          chainId={UniverseChainId.Mainnet}
          feeTier={3000}
          poolId={poolId}
          protocolVersion={ProtocolVersion.V3}
          onPress={onPress}
          {...overrides}
        />
      </LocalizationContextProvider>,
    )
    return onPress
  }

  it('renders pair title from currency infos and invokes onPress', () => {
    const onPress = jest.fn()
    renderPoolRow(undefined, onPress)

    fireEvent.press(screen.getByText('USDC/WETH'))
    expect(onPress).toHaveBeenCalledTimes(1)
  })

  it('shows shortened pool address on subtitle for non-V4 pools', () => {
    renderPoolRow({ protocolVersion: ProtocolVersion.V3 })
    expect(screen.getByText(shortenAddress(poolId))).toBeTruthy()
  })

  it('does not render shortened pool address line for V4', () => {
    renderPoolRow({ protocolVersion: ProtocolVersion.V4 })
    expect(screen.queryByText(shortenAddress(poolId))).toBeNull()
  })

  it('renders metric labels TVL and VOL', () => {
    renderPoolRow({ tvlUSD: 12_345, volume24hUSD: 678 })
    expect(screen.getByText('TVL')).toBeTruthy()
    expect(screen.getByText('VOL')).toBeTruthy()
    expect(screen.getByText('24H')).toBeTruthy()
    expect(screen.getByText('APR')).toBeTruthy()
  })

  it('shows hook badge when hookAddress is set', () => {
    const hookAddress = '0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa'
    renderPoolRow({ hookAddress })
    expect(screen.getByText(shortenAddress(hookAddress, 4))).toBeTruthy()
  })

  it('uses overridden symbols when token0Symbol and token1Symbol are passed', () => {
    renderPoolRow({
      token0Symbol: 'TKA',
      token1Symbol: 'TKB',
    })
    expect(screen.getByText('TKA/TKB')).toBeTruthy()
  })

  it('shows protocol version and fee tier badges', () => {
    renderPoolRow({ protocolVersion: ProtocolVersion.V3 })
    expect(screen.getByText('v3')).toBeTruthy()
    expect(screen.getByText('0.3%')).toBeTruthy()
  })
})
