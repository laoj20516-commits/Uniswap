import { Option } from 'components/WalletModal/Option'
import { useConnect } from 'hooks/useConnect'
import { useSignInWithPasskey } from 'hooks/useSignInWithPasskey'
import { createUseSignInWithPasskeyTestStub } from 'hooks/useSignInWithPasskeyTestStub'
import { mocked } from 'test-utils/mocked'
import { screen } from 'test-utils/render'
import { renderAndFlush } from 'test-utils/renderAndFlush'
import { WALLET_CONNECT_CONNECTOR } from 'test-utils/wagmi/fixtures'
import { CONNECTION_PROVIDER_IDS } from 'uniswap/src/constants/web3'
import type { Connector } from 'wagmi'

jest.mock('hooks/useConnect', () => ({
  ...jest.requireActual('hooks/useConnect'),
  useConnect: jest.fn(),
}))

jest.mock('hooks/useSignInWithPasskey', () => ({
  useSignInWithPasskey: jest.fn(),
}))

jest.mock('components/Icons/LoadingSpinner', () => ({
  __esModule: true,
  default: () => <div data-testid="wallet-option-loader" />,
}))

type OptionConnectState = Pick<ReturnType<typeof useConnect>, 'connectors' | 'isConnecting' | 'variables' | 'connectWallet'>

function mockConnectState({ connectors, pending }: { connectors: readonly Connector[]; pending: Connector | undefined }) {
  const state: OptionConnectState = {
    connectors,
    isConnecting: true,
    variables: pending ? { connector: pending } : {},
    connectWallet: jest.fn(),
  }
  mocked(useConnect).mockReturnValue(state as ReturnType<typeof useConnect>)
}

const walletConnectConnector = WALLET_CONNECT_CONNECTOR

describe('WalletModal Option pending state', () => {
  beforeEach(() => {
    jest.mocked(useSignInWithPasskey).mockReturnValue(createUseSignInWithPasskeyTestStub())
  })

  it('should not show a spinner on an option whose connector is missing while a connect has no target connector', async () => {
    mockConnectState({ connectors: [walletConnectConnector], pending: undefined })

    await renderAndFlush(<Option connectorId={CONNECTION_PROVIDER_IDS.UNISWAP_WALLET_CONNECT_CONNECTOR_ID} />)

    expect(screen.getByText('Uniswap Mobile')).toBeInTheDocument()
    expect(screen.queryByTestId('wallet-option-loader')).not.toBeInTheDocument()
  })

  it('should show a spinner on the option whose connector is being connected', async () => {
    mockConnectState({ connectors: [walletConnectConnector], pending: walletConnectConnector })

    await renderAndFlush(<Option connectorId={CONNECTION_PROVIDER_IDS.WALLET_CONNECT_CONNECTOR_ID} />)

    expect(screen.getByTestId('wallet-option-loader')).toBeInTheDocument()
  })
})
