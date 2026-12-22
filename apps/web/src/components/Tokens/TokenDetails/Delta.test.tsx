import { DeltaArrow } from 'components/Tokens/TokenDetails/Delta'
import { renderAndFlush } from 'test-utils/renderAndFlush'

describe('Delta', () => {
  it('should render correctly', async () => {
    const { asFragment } = await renderAndFlush(<DeltaArrow delta={0} formattedDelta="0.00" />)
    expect(asFragment()).toMatchSnapshot()
  })

  it('should render correctly when delta is positive', async () => {
    const { asFragment } = await renderAndFlush(<DeltaArrow delta={1} formattedDelta="1.00" />)
    expect(asFragment()).toMatchSnapshot()
  })

  it('should render correctly when delta is negative', async () => {
    const { asFragment } = await renderAndFlush(<DeltaArrow delta={-1} formattedDelta="-1.00" />)
    expect(asFragment()).toMatchSnapshot()
  })

  it('should render positive zero when delta is close to zero but positive', async () => {
    const { asFragment } = await renderAndFlush(
      <DeltaArrow delta={0.000000000000000001} formattedDelta="0.00%" />,
    )
    expect(asFragment()).toMatchSnapshot()
  })

  it('should render negative zero when delta is close to zero but negative', async () => {
    const { asFragment } = await renderAndFlush(
      <DeltaArrow delta={-0.000000000000000001} formattedDelta="0.00%" />,
    )
    expect(asFragment()).toMatchSnapshot()
  })

  it('should render positive zero when delta is parsed as positive zero', async () => {
    const { asFragment } = await renderAndFlush(
      <DeltaArrow delta={0.000000000000000001} formattedDelta="0.00" />,
    )
    expect(asFragment()).toMatchSnapshot()
  })

  it('should render positive zero when delta is 0', async () => {
    const { asFragment } = await renderAndFlush(<DeltaArrow delta={0} formattedDelta="0.00" />)
    expect(asFragment()).toMatchSnapshot()
  })
})
