import { InterfaceEventName, WalletConnectionResult } from 'uniswap/src/features/telemetry/events'
import { useAccount } from 'hooks/useAccount'
import {
  createMockAppAccountConnected,
  type MockAppAccount,
} from 'test-utils/appAccountTestDoubles'
import { flushProviderAsyncState } from 'test-utils/flushProviderAsyncState'
import { mocked } from 'test-utils/mocked'
import {
  installStatsigNock,
  statsigNockExtraProxyOriginsFromEnv,
} from 'test-utils/statsigTestNetwork'
import { act } from 'test-utils/render'
import { renderAndFlush } from 'test-utils/renderAndFlush'
import { StatsigTestProvider } from 'uniswap/src/features/gating/StatsigTestProvider'
import { Flex } from 'ui/src'
import { sendAnalyticsEvent } from 'uniswap/src/features/telemetry/send'
import { setUserProperty } from 'uniswap/src/features/telemetry/user'
import type { Connector } from 'wagmi'

jest.mock('hooks/useAccount', () => ({
  useAccount: jest.fn(),
}))
jest.mock('hooks/useEthersProvider', () => ({
  useEthersWeb3Provider: () => {
    return { provider: {}, off: jest.fn(), send: jest.fn().mockResolvedValue('v1') }
  },
}))

const ACCOUNT1 = '0x0000000000000000000000000000000000000000'
const ACCOUNT2 = '0x0000000000000000000000000000000000000001'
const testConnector = { name: 'test' } as Connector

const account1Result: MockAppAccount = createMockAppAccountConnected({
  address: ACCOUNT1,
  chainId: 1,
  connector: testConnector,
})
const account2Result: MockAppAccount = createMockAppAccountConnected({
  address: ACCOUNT2,
  chainId: 1,
  connector: testConnector,
})

jest.mock('uniswap/src/features/telemetry/send', () => ({
  sendAnalyticsEvent: jest.fn(),
}))

jest.mock('uniswap/src/features/telemetry/user', () => ({
  setUserProperty: jest.fn(),
}))

function first<T>(array: T[]): T {
  return array[0]
}

describe('Web3Provider', () => {
  describe('analytics', () => {
    it('sends event when the active account changes', async () => {
      // Arrange
      mocked(useAccount).mockReturnValue(account1Result)
      await renderAndFlush(<Flex />, { web3Updater: true })

      // Assert
      expect(sendAnalyticsEvent).toHaveBeenCalledTimes(2)
      // Sync path sets 5 user props before WALLET_CONNECTED; web3_clientVersion may resolve after flush (+1).
      expect(setUserProperty).toHaveBeenCalledTimes(12)
      expect(sendAnalyticsEvent).toHaveBeenCalledWith(InterfaceEventName.WALLET_CONNECTED, {
        result: WalletConnectionResult.SUCCEEDED,
        wallet_address: '0x0000000000000000000000000000000000000000',
        wallet_name: 'test',
        wallet_type: 'Network',
        is_reconnect: false,
        peer_wallet_agent: '(Injected)',
      })
      const walletConnectedCallOrder = first(mocked(sendAnalyticsEvent).mock.invocationCallOrder)
      const setPropOrders = mocked(setUserProperty).mock.invocationCallOrder
      const setPropsBeforeEvent = setPropOrders.filter((o) => o < walletConnectedCallOrder).length
      expect(setPropsBeforeEvent).toBeGreaterThanOrEqual(5)
    })

    it('sends event with is_reconnect when a previous account reconnects', async () => {
      // Arrange
      mocked(useAccount).mockReturnValue(account1Result)
      const { rerender } = await renderAndFlush(<Flex />, { web3Updater: true })

      mocked(useAccount).mockReturnValue(account2Result)
      await act(async () => {
        rerender(<Flex />)
      })
      await flushProviderAsyncState()

      mocked(useAccount).mockReturnValue(account1Result)
      await act(async () => {
        rerender(<Flex />)
      })
      await flushProviderAsyncState()

      // Assert
      expect(sendAnalyticsEvent).toHaveBeenCalledTimes(4)
      expect(sendAnalyticsEvent).toHaveBeenCalledWith(InterfaceEventName.WALLET_CONNECTED, {
        result: WalletConnectionResult.SUCCEEDED,
        wallet_address: '0x0000000000000000000000000000000000000000',
        wallet_name: 'test',
        wallet_type: 'Network',
        is_reconnect: true,
        peer_wallet_agent: '(Injected)',
      })
    })
  })

  describe('Statsig event logging pipeline (nock)', () => {
    let restoreNock: () => void

    beforeAll(() => {
      restoreNock = installStatsigNock({
        extraProxyOrigins: statsigNockExtraProxyOriginsFromEnv(),
      })
    })

    afterAll(() => {
      restoreNock()
    })

    it('wallet analytics still run with inner enableStatsigEventLogging client', async () => {
      mocked(useAccount).mockReturnValue(account1Result)
      const { unmount } = await renderAndFlush(
        <StatsigTestProvider enableStatsigEventLogging>
          <Flex />
        </StatsigTestProvider>,
        { web3Updater: true },
      )
      expect(sendAnalyticsEvent).toHaveBeenCalledTimes(2)
      unmount()
    })
  })
})
