import { MenuState, miniPortfolioMenuStateAtom } from 'components/AccountDrawer/constants'
import { OtherWalletsModal } from 'components/WalletModal/OtherWalletsModal'
import { recentConnectorIdAtom } from 'components/Web3Provider/constants'
import userEvent from '@testing-library/user-event'
import { useAtomValue, useSetAtom } from 'jotai'
import { useEffect } from 'react'
import { screen } from 'test-utils/render'
import { renderAndFlush } from 'test-utils/renderAndFlush'
import { CONNECTION_PROVIDER_IDS } from 'uniswap/src/constants/web3'
import { TestID } from 'uniswap/src/test/fixtures/testIDs'

function InitializeMenuState({ value }: { value: MenuState }) {
  const setMenu = useSetAtom(miniPortfolioMenuStateAtom)
  useEffect(() => {
    setMenu(value)
  }, [setMenu, value])
  return null
}

function MenuStateProbe() {
  const menu = useAtomValue(miniPortfolioMenuStateAtom)
  return <div data-testid="menu-state-probe">{menu}</div>
}

function InitializeRecentConnector({ value }: { value?: string }) {
  const setRecentConnector = useSetAtom(recentConnectorIdAtom)
  useEffect(() => {
    setRecentConnector(value)
  }, [setRecentConnector, value])
  return null
}

describe('OtherWalletsModal (wagmi/connectors real)', () => {
  beforeEach(() => {
    localStorage.removeItem('recentConnectorId')
  })

  it('renders modal shell with real wallet options', async () => {
    await renderAndFlush(<OtherWalletsModal />)

    expect(screen.getByTestId(TestID.OtherWalletModal)).toBeInTheDocument()
    expect(
      screen.getByTestId(`wallet-option-${CONNECTION_PROVIDER_IDS.UNISWAP_WALLET_CONNECT_CONNECTOR_ID}`),
    ).toBeInTheDocument()
    expect(
      screen.getByTestId(`wallet-option-${CONNECTION_PROVIDER_IDS.WALLET_CONNECT_CONNECTOR_ID}`),
    ).toBeInTheDocument()
    expect(
      screen.getByTestId(`wallet-option-${CONNECTION_PROVIDER_IDS.COINBASE_SDK_CONNECTOR_ID}`),
    ).toBeInTheDocument()
  })

  it('clicking back button switches menu state to default', async () => {
    const user = userEvent.setup()
    await renderAndFlush(
      <>
        <InitializeMenuState value={MenuState.OTHER_WALLETS} />
        <OtherWalletsModal />
        <MenuStateProbe />
      </>,
    )

    expect(screen.getByTestId('menu-state-probe')).toHaveTextContent(MenuState.OTHER_WALLETS)

    await user.click(screen.getByTestId('other-wallets-back-button'))

    expect(screen.getByTestId('menu-state-probe')).toHaveTextContent(MenuState.DEFAULT)
  })

  it('hides Uniswap mobile option when it is the recent connector', async () => {
    await renderAndFlush(
      <>
        <InitializeRecentConnector value={CONNECTION_PROVIDER_IDS.UNISWAP_WALLET_CONNECT_CONNECTOR_ID} />
        <OtherWalletsModal />
      </>,
    )

    expect(
      screen.queryByTestId(`wallet-option-${CONNECTION_PROVIDER_IDS.UNISWAP_WALLET_CONNECT_CONNECTOR_ID}`),
    ).not.toBeInTheDocument()
    expect(
      screen.getByTestId(`wallet-option-${CONNECTION_PROVIDER_IDS.WALLET_CONNECT_CONNECTOR_ID}`),
    ).toBeInTheDocument()
    expect(
      screen.getByTestId(`wallet-option-${CONNECTION_PROVIDER_IDS.COINBASE_SDK_CONNECTOR_ID}`),
    ).toBeInTheDocument()
  })

  it('renders separators count equal to wallet options minus one', async () => {
    const { container } = await renderAndFlush(<OtherWalletsModal />)
    const optionGrid = container.querySelector(`[data-testid="${TestID.OptionGrid}"]`)
    expect(optionGrid).toBeTruthy()

    const optionNodes = container.querySelectorAll('[data-testid^="wallet-option-"]')
    const directChildCount = optionGrid?.children.length ?? 0
    const separatorCount = directChildCount - optionNodes.length

    expect(optionNodes.length).toBeGreaterThan(0)
    expect(separatorCount).toBe(optionNodes.length - 1)
  })
})

