import WalletModal from 'components/WalletModal/index'
import userEvent from '@testing-library/user-event'
import { screen } from 'test-utils/render'
import { renderAndFlush } from 'test-utils/renderAndFlush'
import { CONNECTION_PROVIDER_IDS } from 'uniswap/src/constants/web3'
import { FeatureFlags, FeatureFlagClient, getFeatureFlagName } from 'uniswap/src/features/gating/flags'
import { TestID } from 'uniswap/src/test/fixtures/testIDs'

/**
 * 由 `jest.config.wagmi-connectors-real.cjs` 运行：`setupTests.wagmi-real` **不** 加载 `wagmi/connectors` stub，
 * 使用与生产一致的 `@wagmi/connectors`（WalletConnect / Coinbase SDK 等）。
 *
 * 刻意不用 `jest.mock('wagmi')` / `jest.mock('useFeatureFlag')`：
 * - Wagmi：`Web3Provider` 的 `wagmiConfig` + `ConnectionProvider`
 * - 特性开关：`StatsigTestProvider`（`render(..., { statsigGateValues })` → `AppTestProviders`）
 */
const embeddedWalletGateName = getFeatureFlagName(FeatureFlags.EmbeddedWallet, FeatureFlagClient.Web)

describe('WalletModal (wagmi/connectors real)', () => {
  beforeEach(() => {
    localStorage.removeItem('recentConnectorId')
  })

  it('renders the modal shell and classic title', async () => {
    await renderAndFlush(<WalletModal />)

    expect(screen.getByTestId(TestID.WalletModal)).toBeInTheDocument()
    expect(screen.getByTestId(TestID.OptionGrid)).toBeInTheDocument()
    expect(screen.getByText('Connect a wallet')).toBeInTheDocument()
  })

  it('lists options from real wagmi connectors (WalletConnect + Coinbase SDK; JSDOM has no eip6963 injectors)', async () => {
    await renderAndFlush(<WalletModal />)

    expect(
      screen.getByTestId(`wallet-option-${CONNECTION_PROVIDER_IDS.WALLET_CONNECT_CONNECTOR_ID}`),
    ).toBeInTheDocument()
    expect(
      screen.getByTestId(`wallet-option-${CONNECTION_PROVIDER_IDS.COINBASE_SDK_CONNECTOR_ID}`),
    ).toBeInTheDocument()
  })

  it('expands the connector grid when the "Other wallets" toggle is clicked (classic mode)', async () => {
    const user = userEvent.setup()
    await renderAndFlush(<WalletModal />)

    const grid = screen.getByTestId(TestID.OptionGrid)
    expect(grid.getAttribute('data-wallets-grid-expanded')).toBe('false')

    await user.click(screen.getByTestId(TestID.WalletModalOtherWalletsToggle))

    expect(grid.getAttribute('data-wallets-grid-expanded')).toBe('true')
    expect(
      screen.getByTestId(`wallet-option-${CONNECTION_PROVIDER_IDS.WALLET_CONNECT_CONNECTOR_ID}`),
    ).toBeInTheDocument()
  })

  it('embedded wallet mode: title + no separate "Other wallets" toggle + grid expanded', async () => {
    await renderAndFlush(<WalletModal />, { statsigGateValues: { [embeddedWalletGateName]: true } })

    expect(screen.getByText('Log in or connect')).toBeInTheDocument()
    expect(screen.queryByTestId('wallet-modal-other-wallets-toggle')).not.toBeInTheDocument()

    const grid = screen.getByTestId(TestID.OptionGrid)
    expect(grid.getAttribute('data-wallets-grid-expanded')).toBe('true')
  })

  it('embedded mode on desktop shows the OTHER_WALLETS option row', async () => {
    await renderAndFlush(<WalletModal />, { statsigGateValues: { [embeddedWalletGateName]: true } })

    expect(screen.getByTestId('wallet-option-OTHER_WALLETS')).toBeInTheDocument()
  })
})
