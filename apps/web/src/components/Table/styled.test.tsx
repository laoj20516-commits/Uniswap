import { TokenLinkCell } from 'components/Table/styled'
import { validBEPoolToken0 } from 'test-utils/pools/fixtures'
import { screen } from 'test-utils/render'
import { renderAndFlush } from 'test-utils/renderAndFlush'
import { Chain } from 'uniswap/src/data/graphql/uniswap-data-api/__generated__/types-and-hooks'

describe('TokenLinkCell', () => {
  it('renders unknown token', async () => {
    const { asFragment } = await renderAndFlush(
      <TokenLinkCell token={{ ...validBEPoolToken0, symbol: undefined }} />,
    )
    expect(screen.getByText('UNKNOWN')).toBeDefined()
    expect(asFragment()).toMatchSnapshot()
  })

  it('renders known token on mainnet', async () => {
    const { asFragment } = await renderAndFlush(<TokenLinkCell token={validBEPoolToken0} />)
    expect(screen.getByText('USDC')).toBeDefined()
    expect(asFragment()).toMatchSnapshot()
  })

  it('renders known token on a different chain', async () => {
    const { asFragment } = await renderAndFlush(
      <TokenLinkCell token={{ ...validBEPoolToken0, chain: Chain.Polygon }} />,
    )
    const networkLogo = screen.getByTestId('network-logo')
    expect(networkLogo.querySelector('img')).toHaveAttribute('src', 'polygon-logo.png')
    expect(asFragment()).toMatchSnapshot()
  })
})
