import { PositionStatus } from '@uniswap/client-pools/dist/pools/v1/types_pb'
import { LiquidityPositionStatusIndicator } from 'components/Liquidity/LiquidityPositionStatusIndicator'
import { renderAndFlush } from 'test-utils/renderAndFlush'

describe('LiquidityPositionStatusIndicator', () => {
  it('should say in range', async () => {
    const { getByText } = await renderAndFlush(
      <LiquidityPositionStatusIndicator status={PositionStatus.IN_RANGE} />,
    )
    expect(getByText('In range')).toBeInTheDocument()
  })
  it('should say out of range', async () => {
    const { getByText } = await renderAndFlush(
      <LiquidityPositionStatusIndicator status={PositionStatus.OUT_OF_RANGE} />,
    )
    expect(getByText('Out of range')).toBeInTheDocument()
  })
  it('should say closed', async () => {
    const { getByText } = await renderAndFlush(
      <LiquidityPositionStatusIndicator status={PositionStatus.CLOSED} />,
    )
    expect(getByText('Closed')).toBeInTheDocument()
  })
  it('should not render if status is unspecified', async () => {
    const { container } = await renderAndFlush(
      <LiquidityPositionStatusIndicator status={PositionStatus.UNSPECIFIED} />,
    )
    expect(container).not.toHaveTextContent('In range')
    expect(container).not.toHaveTextContent('Out of range')
    expect(container).not.toHaveTextContent('Closed')
  })
})
