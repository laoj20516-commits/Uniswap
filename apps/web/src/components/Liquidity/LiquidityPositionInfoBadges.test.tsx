import { LiquidityPositionInfoBadges } from 'components/Liquidity/LiquidityPositionInfoBadges'
import { renderAndFlush } from 'test-utils/renderAndFlush'

describe('LiquidityPositionInfoBadges', () => {
  it('should render with default size', async () => {
    const { getByText } = await renderAndFlush(
      <LiquidityPositionInfoBadges versionLabel="2" feeTier="100" size="default" />,
    )
    expect(getByText('2')).toBeInTheDocument()
  })

  it('should render with small size', async () => {
    const { getByText } = await renderAndFlush(
      <LiquidityPositionInfoBadges versionLabel="2" feeTier="100" size="small" />,
    )
    expect(getByText('2')).toBeInTheDocument()
  })

  it('should render with multiple badges', async () => {
    const { getByText } = await renderAndFlush(
      <LiquidityPositionInfoBadges versionLabel="2" feeTier="100" size="default" />,
    )
    expect(getByText('2')).toBeInTheDocument()
    expect(getByText('0.01%')).toBeInTheDocument()
  })
})
