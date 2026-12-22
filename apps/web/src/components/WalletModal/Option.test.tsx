import { act } from '@testing-library/react'
import { Option, AlternativeOption } from 'components/WalletModal/Option'
import { recentConnectorIdAtom } from 'components/Web3Provider/constants'
import userEvent from '@testing-library/user-event'
import { useSignInWithPasskey } from 'hooks/useSignInWithPasskey'
import { createUseSignInWithPasskeyTestStub } from 'hooks/useSignInWithPasskeyTestStub'
import { getDefaultStore } from 'jotai'
import { screen } from 'test-utils/render'
import { renderAndFlush } from 'test-utils/renderAndFlush'
import { CONNECTION_PROVIDER_IDS } from 'uniswap/src/constants/web3'
import { FeatureFlags, FeatureFlagClient, getFeatureFlagName } from 'uniswap/src/features/gating/flags'

jest.mock('hooks/useSignInWithPasskey', () => ({
  useSignInWithPasskey: jest.fn(),
}))

const embeddedWalletGateName = getFeatureFlagName(FeatureFlags.EmbeddedWallet, FeatureFlagClient.Web)

describe('WalletModal Option', () => {
  beforeEach(() => {
    act(() => {
      getDefaultStore().set(recentConnectorIdAtom, undefined)
    })
    jest.mocked(useSignInWithPasskey).mockReturnValue(createUseSignInWithPasskeyTestStub())
  })

  it('should render WalletConnect row with stable test id and connector label from wagmi', async () => {
    await renderAndFlush(<Option connectorId={CONNECTION_PROVIDER_IDS.WALLET_CONNECT_CONNECTOR_ID} />)

    expect(screen.getByTestId(`wallet-option-${CONNECTION_PROVIDER_IDS.WALLET_CONNECT_CONNECTOR_ID}`)).toBeInTheDocument()
    expect(screen.getByText('WalletConnect')).toBeInTheDocument()
    expect(screen.getByRole('img', { name: 'WalletConnect' })).toBeInTheDocument()
  })

  it('should render Coinbase Wallet row from real connector list', async () => {
    await renderAndFlush(<Option connectorId={CONNECTION_PROVIDER_IDS.COINBASE_SDK_CONNECTOR_ID} />)

    expect(screen.getByTestId(`wallet-option-${CONNECTION_PROVIDER_IDS.COINBASE_SDK_CONNECTOR_ID}`)).toBeInTheDocument()
    expect(screen.getByText('Coinbase Wallet')).toBeInTheDocument()
  })

  it('should render Uniswap Mobile row when connector is absent from wagmi config (desktop uses ScanQr, not img override)', async () => {
    await renderAndFlush(<Option connectorId={CONNECTION_PROVIDER_IDS.UNISWAP_WALLET_CONNECT_CONNECTOR_ID} />)

    expect(screen.getByTestId(`wallet-option-${CONNECTION_PROVIDER_IDS.UNISWAP_WALLET_CONNECT_CONNECTOR_ID}`)).toBeInTheDocument()
    expect(screen.getByText('Uniswap Mobile')).toBeInTheDocument()
    expect(document.querySelector('.wallet-connector-icon')).not.toBeInTheDocument()
  })

  it('should render Other wallets row with chevron affordance and translated title', async () => {
    await renderAndFlush(<Option connectorId={AlternativeOption.OTHER_WALLETS} />)

    expect(screen.getByTestId(`wallet-option-${AlternativeOption.OTHER_WALLETS}`)).toBeInTheDocument()
    expect(screen.getByText('Other wallets')).toBeInTheDocument()
  })

  it('should show Recent badge when connector id matches persisted recentConnectorId atom', async () => {
    act(() => {
      getDefaultStore().set(recentConnectorIdAtom, CONNECTION_PROVIDER_IDS.WALLET_CONNECT_CONNECTOR_ID)
    })

    await renderAndFlush(<Option connectorId={CONNECTION_PROVIDER_IDS.WALLET_CONNECT_CONNECTOR_ID} />)

    expect(screen.getByText('Recent')).toBeInTheDocument()
  })

  it('should show Detected label when detected prop is true', async () => {
    await renderAndFlush(
      <Option connectorId={CONNECTION_PROVIDER_IDS.WALLET_CONNECT_CONNECTOR_ID} detected />,
    )

    expect(screen.getByText('Detected')).toBeInTheDocument()
  })

  it('should render embedded wallet copy when EmbeddedWallet gate is enabled via StatsigTestProvider', async () => {
    await renderAndFlush(<Option connectorId={CONNECTION_PROVIDER_IDS.EMBEDDED_WALLET_CONNECTOR_ID} />, {
      statsigGateValues: { [embeddedWalletGateName]: true },
    })

    expect(screen.getByTestId(`wallet-option-${CONNECTION_PROVIDER_IDS.EMBEDDED_WALLET_CONNECTOR_ID}`)).toBeInTheDocument()
    expect(screen.getByText('Log in with passkey')).toBeInTheDocument()
  })

  it('should invoke optional onPress when row is activated (Trace logPress may chain onClick with Tamagui onPress)', async () => {
    const user = userEvent.setup()
    const onPress = jest.fn()

    await renderAndFlush(
      <Option connectorId={CONNECTION_PROVIDER_IDS.WALLET_CONNECT_CONNECTOR_ID} onPress={onPress} />,
    )

    await user.click(screen.getByTestId(`wallet-option-${CONNECTION_PROVIDER_IDS.WALLET_CONNECT_CONNECTOR_ID}`))

    expect(onPress).toHaveBeenCalled()
  })

  it('should not start another passkey sign-in while one is already pending', async () => {
    const user = userEvent.setup()
    const mutateAsync = jest.fn().mockResolvedValue('0x0000000000000000000000000000000000000001')

    jest.mocked(useSignInWithPasskey).mockReturnValue(
      createUseSignInWithPasskeyTestStub({
        state: 'pending',
        mutateAsync,
      }),
    )

    await renderAndFlush(<Option connectorId={CONNECTION_PROVIDER_IDS.EMBEDDED_WALLET_CONNECTOR_ID} />, {
      statsigGateValues: { [embeddedWalletGateName]: true },
    })

    await user.click(screen.getByTestId(`wallet-option-${CONNECTION_PROVIDER_IDS.EMBEDDED_WALLET_CONNECTOR_ID}`))

    expect(mutateAsync).not.toHaveBeenCalled()
  })
})
