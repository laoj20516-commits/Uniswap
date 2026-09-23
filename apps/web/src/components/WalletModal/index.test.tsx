import WalletModal from 'components/WalletModal/index'
import { screen } from 'test-utils/render'
import { renderAndFlush } from 'test-utils/renderAndFlush'
import { TestID } from 'uniswap/src/test/fixtures/testIDs'

/**
 * 默认 Jest（`setupTests.wagmiConnectorsStub`）下的轻量冒烟：不依赖真实 WalletConnect / Coinbase SDK 包体。
 * 与 `wagmi/connectors` 行为强相关的断言放在 `index.wagmi-connectors.test.tsx`，由 `yarn test:wagmi-connectors` 跑。
 */
describe('WalletModal (smoke, stub connectors)', () => {
  beforeEach(() => {
    localStorage.removeItem('recentConnectorId')
  })

  it('renders the modal shell', async () => {
    await renderAndFlush(<WalletModal />)
    expect(screen.getByTestId(TestID.WalletModal)).toBeInTheDocument()
    expect(screen.getByTestId(TestID.OptionGrid)).toBeInTheDocument()
  })
})
