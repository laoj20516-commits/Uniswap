import Pools from 'components/AccountDrawer/MiniPortfolio/Pools/PoolsTab'
import useMultiChainPositions from 'components/AccountDrawer/MiniPortfolio/Pools/useMultiChainPositions'
import { mocked } from 'test-utils/mocked'
import { owner, useMultiChainPositionsReturnValue } from 'test-utils/pools/fixtures'
import { renderAndFlush } from 'test-utils/renderAndFlush'

jest.mock('./useMultiChainPositions', () => ({
  __esModule: true,
  default: jest.fn(),
}))

jest.spyOn(console, 'warn').mockImplementation()

beforeEach(() => {
  mocked(useMultiChainPositions).mockReturnValue(useMultiChainPositionsReturnValue)
})
test('Pools should render LP positions', async () => {
  const props = { account: owner }
  const { container } = await renderAndFlush(<Pools {...props} />)
  expect(container).not.toBeEmptyDOMElement()
})
