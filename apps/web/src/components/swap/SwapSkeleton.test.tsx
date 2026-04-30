import { SwapSkeleton } from 'components/swap/SwapSkeleton'
import { renderAndFlush } from 'test-utils/renderAndFlush'

describe('SwapSkeleton.tsx', () => {
  it('renders a skeleton', async () => {
    const { asFragment } = await renderAndFlush(<SwapSkeleton />)
    expect(asFragment()).toMatchSnapshot()
  })
})
