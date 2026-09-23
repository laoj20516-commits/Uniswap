import { act, renderHook, waitFor } from 'test-utils/renderHookUnit'
import { ConnectionContext } from 'hooks/connectionProvider'
import { useConnect } from 'hooks/useConnect'
import { PropsWithChildren, useContext, useMemo } from 'react'
import { flushProviderAsyncState } from 'test-utils/flushProviderAsyncState'
import { renderHookAndFlush } from 'test-utils/renderAndFlush'
import { CONNECTION_PROVIDER_IDS } from 'uniswap/src/constants/web3'
import { useConfig } from 'wagmi'

/**
 * `useConnect()` 的 `connectWallet` 调用的是 **ConnectionContext** 里的 `connection.connect`，
 * 不是返回值展开对象上的副本；对后者 `spyOn` 不会拦截。这里同时暴露 `wagmiContext` 供 spy 真实 `connect`。
 */
function useConnectHarness() {
  const wagmiContext = useContext(ConnectionContext)
  const connection = useConnect()
  const { connectors } = useConfig()
  const injectedConnector = useMemo(
    () => connectors.find((c) => c.id === CONNECTION_PROVIDER_IDS.INJECTED_CONNECTOR_ID),
    [connectors],
  )
  return { connection, wagmiContext, connectors, injectedConnector }
}

function MinimalWrapper({ children }: PropsWithChildren) {
  return <>{children}</>
}

function installMockEthereum() {
  const request = jest.fn(async (args: { method: string; params?: unknown[] }) => {
    const { method } = args
    if (method === 'eth_chainId') {
      return '0x1'
    }
    if (method === 'eth_accounts') {
      return []
    }
    if (method === 'eth_requestAccounts') {
      return ['0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266']
    }
    return null
  })
  Object.defineProperty(window, 'ethereum', {
    configurable: true,
    writable: true,
    value: { request },
  })
  return request
}

describe('useConnect (real ConnectionProvider + wagmi)', () => {
  beforeEach(() => {
    localStorage.removeItem('recentConnectorId')
  })

  afterEach(() => {
    delete window.ethereum
  })

  it('should throw when used outside ConnectionProvider', () => {
    const consoleError = jest.spyOn(console, 'error').mockImplementation(() => {})
    try {
      expect(() => {
        renderHook(() => useConnect(), { wrapper: MinimalWrapper })
      }).toThrow('useConnect must be used within a ConnectionProvider')
    } finally {
      consoleError.mockRestore()
    }
  })

  it('should call wagmi connection.connect when connectWallet succeeds', async () => {
    installMockEthereum()

    const { result } = await renderHookAndFlush(() => useConnectHarness())
    const injected = result.current.injectedConnector
    expect(injected).toBeDefined()

    const connectSpy = jest.spyOn(result.current.wagmiContext!, 'connect')

    await act(async () => {
      await result.current.connection.connectWallet(injected!)
      await flushProviderAsyncState()
    })
    await flushProviderAsyncState()

    expect(connectSpy).toHaveBeenCalled()
    expect(result.current.connection.error).toBeNull()
    connectSpy.mockRestore()
  })

  it('should set error when connectWallet rejects', async () => {
    const { result } = await renderHookAndFlush(() => useConnectHarness())
    const injected = result.current.injectedConnector
    expect(injected).toBeDefined()

    const connectSpy = jest.spyOn(result.current.wagmiContext!, 'connect').mockRejectedValue(new Error('user-cancel') as never)

    await act(async () => {
      await result.current.connection.connectWallet(injected!)
    })

    await waitFor(() => {
      expect(result.current.connection.error?.message).toBe('user-cancel')
    })
    connectSpy.mockRestore()
  })

  it('should request accounts and retry once for coinbase 4100 unauthorized sequencing error', async () => {
    const { result } = await renderHookAndFlush(() => useConnectHarness())
    const requestSpy = jest.fn().mockResolvedValue(['0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266'])
    const coinbaseConnector = {
      id: CONNECTION_PROVIDER_IDS.COINBASE_SDK_CONNECTOR_ID,
      name: 'Coinbase Wallet',
      type: 'coinbaseWallet',
      getProvider: jest.fn().mockResolvedValue({ request: requestSpy }),
    } as any
    const connectSpy = jest
      .spyOn(result.current.wagmiContext!, 'connect')
      .mockRejectedValueOnce({
        code: 4100,
        message: "Must call 'eth_requestAccounts' before other methods",
      } as never)
      .mockResolvedValueOnce(undefined as never)

    await act(async () => {
      await result.current.connection.connectWallet(coinbaseConnector)
    })
    await flushProviderAsyncState()

    expect(requestSpy).toHaveBeenCalledWith({ method: 'eth_requestAccounts' })
    expect(connectSpy).toHaveBeenCalledTimes(2)
    expect(result.current.connection.error).toBeNull()
    connectSpy.mockRestore()
  })

  it('should call wagmi disconnect and post permit channel on disconnectWallet', async () => {
    const postMessageSpy = jest.spyOn(BroadcastChannel.prototype, 'postMessage')

    const { result } = await renderHookAndFlush(() => useConnect())

    await act(async () => {
      result.current.disconnectWallet()
    })
    await flushProviderAsyncState()

    expect(postMessageSpy).toHaveBeenCalledWith(
      expect.objectContaining({ type: 'walletDisconnected' }),
    )
    postMessageSpy.mockRestore()
  })

  it('should clear error via clearError', async () => {
    const { result } = await renderHookAndFlush(() => useConnectHarness())
    const injected = result.current.injectedConnector
    expect(injected).toBeDefined()

    const connectSpy = jest.spyOn(result.current.wagmiContext!, 'connect').mockRejectedValue(new Error('fail') as never)

    await act(async () => {
      await result.current.connection.connectWallet(injected!)
    })

    await waitFor(() => {
      expect(result.current.connection.error).not.toBeNull()
    })

    act(() => {
      result.current.connection.clearError()
    })
    expect(result.current.connection.error).toBeNull()
    connectSpy.mockRestore()
  })

  it('should expose isPending false when wagmi connect mutation is idle', async () => {
    const { result } = await renderHookAndFlush(() => useConnectHarness())
    expect(result.current.wagmiContext?.status).toBe('idle')
    expect(result.current.connection.isPending).toBe(false)
  })
})
