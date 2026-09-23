import Web3Status from 'components/Web3Status'
import { screen } from 'test-utils/render'
import { renderAndFlush } from 'test-utils/renderAndFlush'
import { TestID } from 'uniswap/src/test/fixtures/testIDs'

/**
 * 默认 Jest harness（含 `setupTests.wagmiConnectorsStub`）：不 mock `wagmi` / `useAccount`，
 * 使用与生产一致的 {@link AppTestProviders} 树；未注入 `window.ethereum` 时为断开连接态。
 *
 * 与真实 `wagmi/connectors`、注入钱包连接的交互见 `index.wagmi-connectors.test.tsx`（`yarn test:wagmi-connectors`）。
 */
describe('Web3Status (smoke)', () => {
  it('renders the navbar connect wallet CTA when disconnected', async () => {
    await renderAndFlush(<Web3Status />)

    expect(screen.getByTestId(TestID.NavbarConnectWallet)).toBeInTheDocument()
  })

  it('exposes exactly one NavbarConnectWallet test id when disconnected', async () => {
    await renderAndFlush(<Web3Status />)

    expect(screen.getAllByTestId(TestID.NavbarConnectWallet)).toHaveLength(1)
  })
})
