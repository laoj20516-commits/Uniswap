import userEvent from '@testing-library/user-event'
import { CurrentPageBreadcrumb } from 'components/BreadcrumbNav'
import { NATIVE_CHAIN_ID } from 'constants/tokens'
import { TokenFromList } from 'state/lists/tokenFromList'
import { directNonEmptyTextNodes } from 'test-utils/directNonEmptyTextNodes'
import { screen } from 'test-utils/render'
import { renderAndFlush } from 'test-utils/renderAndFlush'
import { nativeOnChain } from 'uniswap/src/constants/tokens'
import { UniverseChainId } from 'uniswap/src/features/chains/types'

describe('BreadcrumbNav', () => {
  it('renders hover components correctly', async () => {
    const currency = new TokenFromList({
      chainId: 1,
      address: '0x2260fac5e5542a773aa44fbcfedf7c193bc2c599',
      name: 'Wrapped BTC',
      decimals: 18,
      symbol: 'WBTC',
    })
    const { asFragment } = await renderAndFlush(
      <CurrentPageBreadcrumb
        address="0x2260fac5e5542a773aa44fbcfedf7c193bc2c599"
        currency={currency}
      />,
    )
    expect(asFragment()).toMatchSnapshot()

    await userEvent.hover(screen.getByTestId('current-breadcrumb'))
    expect(screen.getByTestId('breadcrumb-hover-copy')).toBeInTheDocument()
    await userEvent.unhover(screen.getByTestId('current-breadcrumb'))
    expect(screen.queryByTestId('breadcrumb-hover-copy')).not.toBeInTheDocument()
  })

  it('does not display address hover for native tokens', async () => {
    const ETH = nativeOnChain(UniverseChainId.Mainnet)
    const { asFragment } = await renderAndFlush(
      <CurrentPageBreadcrumb address={NATIVE_CHAIN_ID} currency={ETH} />,
    )
    expect(asFragment()).toMatchSnapshot()

    await userEvent.hover(screen.getByTestId('current-breadcrumb'))
    expect(screen.queryByTestId('breadcrumb-hover-copy')).not.toBeInTheDocument()
  })

  it('pool breadcrumb: address row has no raw text nodes under Tamagui Flex (shortened address in Text)', async () => {
    await renderAndFlush(
      <CurrentPageBreadcrumb
        address="0x88e6a0c2ddd26feeb64f039a2c41296fcb3f5640"
        poolName="USDC / ETH"
      />,
    )
    expect(screen.getByText('USDC / ETH')).toBeInTheDocument()
    const addressRow = screen.getByTestId('breadcrumb-token-address')
    expect(directNonEmptyTextNodes(addressRow)).toHaveLength(0)
  })
})
