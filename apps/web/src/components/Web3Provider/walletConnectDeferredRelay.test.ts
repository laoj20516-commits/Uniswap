import {
  resetWalletConnectDeferredRelayStateForTests,
  walletConnectWithDeferredRelay,
} from 'components/Web3Provider/walletConnectDeferredRelay'
import { WC_PARAMS } from 'components/Web3Provider/walletConnect'
import { resetWalletConnectLifecycleCleanupForTests } from 'connection/walletConnectLifecycleCleanup'
import { resetWalletConnectRelayInitPolicyForTests } from 'connection/walletConnectRelayInitPolicy'

const mockConnect = jest.fn()

jest.mock('wagmi/connectors', () => ({
  walletConnect: () => () => ({
    connect: mockConnect,
    getProvider: jest.fn(),
    isAuthorized: jest.fn(),
    disconnect: jest.fn(),
  }),
}))

jest.mock('connection/walletConnectConnectorInvocation', () => ({
  invokeWalletConnectConnectorMethod: (fn: () => Promise<unknown>) => fn(),
  runWalletConnectUserConnect: (fn: () => Promise<unknown>) => fn(),
}))

describe('walletConnectWithDeferredRelay', () => {
  beforeEach(() => {
    resetWalletConnectDeferredRelayStateForTests()
    resetWalletConnectRelayInitPolicyForTests()
    resetWalletConnectLifecycleCleanupForTests()
    mockConnect.mockReset()
  })

  it('should coalesce overlapping connect calls into one SDK connect', async () => {
    let resolveConnect!: (value: { accounts: string[] }) => void
    mockConnect.mockImplementation(
      () =>
        new Promise((resolve) => {
          resolveConnect = resolve
        }),
    )

    const connector = walletConnectWithDeferredRelay(WC_PARAMS)({
      chains: [],
    } as never)

    const first = connector.connect({ chainId: 1 })
    const second = connector.connect({ chainId: 1 })

    expect(mockConnect).toHaveBeenCalledTimes(1)

    resolveConnect({ accounts: ['0xabc'] })
    await expect(Promise.all([first, second])).resolves.toEqual([
      { accounts: ['0xabc'] },
      { accounts: ['0xabc'] },
    ])
  })
})
