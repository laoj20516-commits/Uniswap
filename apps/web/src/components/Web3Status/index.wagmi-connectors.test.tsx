import Web3Status from 'components/Web3Status'
import { useConnect } from 'hooks/useConnect'
import { act, fireEvent, screen, waitFor } from 'test-utils/render'
import { flushProviderAsyncState } from 'test-utils/flushProviderAsyncState'
import { renderAndFlush } from 'test-utils/renderAndFlush'
import { useMemo } from 'react'
import userEvent from '@testing-library/user-event'
import { CONNECTION_PROVIDER_IDS } from 'uniswap/src/constants/web3'
import { TestID } from 'uniswap/src/test/fixtures/testIDs'
import { useConfig } from 'wagmi'

/**
 * 由 `jest.config.wagmi-connectors-real.cjs` 运行：`setupTests.wagmi-real` 不加载 `wagmi/connectors` stub，
 * 使用与生产一致的连接器注册表 + `Web3Provider` / `ConnectionProvider`。
 *
 * 不 `jest.mock('wagmi')` / `jest.mock('hooks/useAccount')`：连接态由真实 `connect` + EIP-1193 注入驱动。
 * 仅安装浏览器级 `window.ethereum` 替身（在 `hooks/useConnect.test.tsx` 的 `request` 基础上增加 `on` /
 * `removeListener`，以满足真实 `injected` 连接器），非模块 mock。
 */

/**
 * 与 `jestWagmiConnectorStub` 一致：`@wagmi/core` 的 `injected` 连接器在 `connect` 时会调用
 * `provider.on('accountsChanged' | 'chainChanged' | 'disconnect')`，仅 stub `request` 会在真实连接器下抛错。
 */
function installMockEthereum(initialAccounts: string[] = []): jest.Mock {
  const listeners = new Map<string, Set<(...args: unknown[]) => void>>()
  const addListener = (event: string, handler: (...args: unknown[]) => void) => {
    let set = listeners.get(event)
    if (!set) {
      set = new Set()
      listeners.set(event, set)
    }
    set.add(handler)
  }
  const removeListener = (event: string, handler: (...args: unknown[]) => void) => {
    listeners.get(event)?.delete(handler)
  }

  const request = jest.fn(async (args: { method: string; params?: unknown[] }) => {
    const { method } = args
    if (method === 'eth_chainId') {
      return '0x1'
    }
    if (method === 'eth_accounts') {
      return initialAccounts
    }
    if (method === 'eth_requestAccounts') {
      return ['0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266']
    }
    if (method === 'wallet_requestPermissions') {
      // 走与 MetaMask 相同的降级路径，继续用 `eth_requestAccounts`
      throw new Error('wallet_requestPermissions not supported in jsdom mock')
    }
    return null
  })

  const provider = {
    request,
    isMetaMask: true,
    on: (event: string, handler: (...args: unknown[]) => void) => addListener(event, handler),
    removeListener: (event: string, handler: (...args: unknown[]) => void) =>
      removeListener(event, handler),
  }

  Object.defineProperty(window, 'ethereum', {
    configurable: true,
    writable: true,
    value: provider,
  })
  return request
}

function ConnectInjectedThenWeb3StatusHarness() {
  const { connectWallet } = useConnect()
  const { connectors } = useConfig()
  const injected = useMemo(
    () => connectors.find((c) => c.id === CONNECTION_PROVIDER_IDS.INJECTED_CONNECTOR_ID),
    [connectors],
  )

  return (
    <>
      <button
        type="button"
        data-testid="web3-status-integration-connect-injected"
        onClick={async () => {
          if (injected) {
            await connectWallet(injected)
          }
        }}
      >
        connect-injected
      </button>
      <Web3Status />
    </>
  )
}

describe('Web3Status (wagmi/connectors real)', () => {
  let consoleErrorSpy: jest.SpyInstance

  beforeAll(() => {
    localStorage.removeItem('wagmi.store')
    localStorage.removeItem('recentAccountIdentifierMap')
    localStorage.removeItem('recentConnectorId')
  })

  beforeEach(() => {
    consoleErrorSpy = jest.spyOn(console, 'error').mockImplementation(() => {})
  })

  afterEach(() => {
    consoleErrorSpy.mockRestore()
  })

  it('opens from connected Web3Status and closes via Escape, outside click, and toggle', async () => {
    const user = userEvent.setup()
    installMockEthereum()

    await renderAndFlush(<ConnectInjectedThenWeb3StatusHarness />)

    await act(async () => {
      await user.click(screen.getByTestId('web3-status-integration-connect-injected'))
    })
    await flushProviderAsyncState()

    const connected = await screen.findByTestId(TestID.Web3StatusConnected)
    expect(connected).toBeInTheDocument()
    expect(screen.getAllByTestId(TestID.Web3StatusConnected)).toHaveLength(1)

    await act(async () => {
      await user.click(connected)
    })
    await waitFor(() => {
      expect(screen.getByTestId(TestID.WalletDisconnect)).toBeInTheDocument()
    })

    fireEvent.keyDown(document, { key: 'Escape' })
    await waitFor(() => {
      expect(screen.queryByTestId('close-account-drawer')).not.toBeInTheDocument()
    })

    await act(async () => {
      await user.click(connected)
    })
    const outsideCloseArea = await screen.findByTestId('close-account-drawer')
    await act(async () => {
      await user.click(outsideCloseArea)
    })
    await waitFor(() => {
      expect(screen.queryByTestId('close-account-drawer')).not.toBeInTheDocument()
    })

    await act(async () => {
      await user.click(connected)
    })
    await waitFor(() => {
      expect(screen.getByTestId('close-account-drawer')).toBeInTheDocument()
    })
    await act(async () => {
      await user.click(connected)
    })
    await waitFor(() => {
      expect(screen.queryByTestId('close-account-drawer')).not.toBeInTheDocument()
    })
  })
})
