import { Token } from '@uniswap/sdk-core'
import { ActivitySection } from 'components/Tokens/TokenDetails/ActivitySection'
import { useTDPContext } from 'pages/TokenDetails/TDPContext'
import { mocked } from 'test-utils/mocked'
import { screen } from 'test-utils/render'
import { renderAndFlush } from 'test-utils/renderAndFlush'
import { createMockLoadedTdpContext } from 'test-utils/tdpContextTestDoubles'

const mockToken = new Token(
  1,
  '0xc02aaa39b223fe8d0a0e5c4f27ead9083c756cc2',
  18,
  'WETH',
  'Wrapped Ether',
)

jest.mock('pages/TokenDetails/TDPContext', () => ({
  useTDPContext: jest.fn(),
}))

describe('ActivitySection', () => {
  beforeEach(() => {
    mocked(useTDPContext).mockReturnValue(
      createMockLoadedTdpContext({
        address: mockToken.address,
        currency: mockToken,
      }),
    )
  })

  it('has Pools and Transactions tabs', async () => {
    await renderAndFlush(<ActivitySection />)

    expect(screen.getByText('Pools')).toBeInTheDocument()
    expect(screen.getByText('Transactions')).toBeInTheDocument()
  })
})
