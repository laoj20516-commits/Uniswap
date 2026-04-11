import { renderHook, act } from '@testing-library/react'
import {
  ConnectionContext,
  type ConnectionContextType,
  postWalletDisconnectedToPermitChannel,
} from 'hooks/connectionProvider'
import { useConnect } from 'hooks/useConnect'
import { PropsWithChildren } from 'react'
import { mocked } from 'test-utils/mocked'
import {
  createMockConnectRejecting,
  createMockConnectionContext,
  createMockWagmiAccountDisconnected,
  createMockUseDisconnectIdle,
  createTestConnector,
} from 'test-utils/wagmiHookTestDoubles'
import { useAccount, useChainId, useDisconnect } from 'wagmi'

jest.mock('hooks/connectionProvider', () => {
  const actual = jest.requireActual<typeof import('hooks/connectionProvider')>('hooks/connectionProvider')
  return {
    ...actual,
    postWalletDisconnectedToPermitChannel: jest.fn(),
  }
})

jest.mock('wagmi', () => {
  const actual = jest.requireActual<typeof import('wagmi')>('wagmi')
  return {
    ...actual,
    useAccount: jest.fn(),
    useDisconnect: jest.fn(),
    useChainId: jest.fn(),
  }
})

const CTX_ID = 'test-ctx'

function createConnectionWrapper(mockConnection: ConnectionContextType) {
  return function Wrapper({ children }: PropsWithChildren) {
    return <ConnectionContext.Provider value={mockConnection}>{children}</ConnectionContext.Provider>
  }
}

describe('useConnect', () => {
  const mockDisconnect = jest.fn()
  let consoleErrorSpy: jest.SpyInstance

  beforeEach(() => {
    jest.clearAllMocks()
    consoleErrorSpy = jest.spyOn(console, 'error').mockImplementation(() => {})

    mocked(useAccount).mockReturnValue(createMockWagmiAccountDisconnected())

    mocked(useChainId).mockReturnValue(1)

    mocked(useDisconnect).mockReturnValue(
      createMockUseDisconnectIdle({ connectors: [], disconnect: mockDisconnect }),
    )
  })

  afterEach(() => {
    consoleErrorSpy.mockRestore()
  })

  it('should throw when used outside ConnectionProvider', () => {
    expect(() => {
      renderHook(() => useConnect())
    }).toThrow('useConnect must be used within a ConnectionProvider')
  })

  it('should call connection.connect when connectWallet succeeds', async () => {
    const mockConnection = createMockConnectionContext({ __ctxId: CTX_ID })
    const connector = createTestConnector({ id: 'mock', name: 'Mock' })

    const { result } = renderHook(() => useConnect(), {
      wrapper: createConnectionWrapper(mockConnection),
    })

    await act(async () => {
      await result.current.connectWallet(connector)
    })

    expect(mockConnection.connect).toHaveBeenCalledWith({ connector })
    expect(result.current.error).toBeNull()
  })

  it('should set error when connectWallet rejects', async () => {
    const mockConnection = createMockConnectionContext({
      __ctxId: CTX_ID,
      connect: createMockConnectRejecting(new Error('user-cancel')),
    })
    const connector = createTestConnector({ id: 'mock', name: 'Mock' })

    const { result } = renderHook(() => useConnect(), {
      wrapper: createConnectionWrapper(mockConnection),
    })

    await act(async () => {
      await result.current.connectWallet(connector)
    })

    expect(result.current.error?.message).toBe('user-cancel')
  })

  it('should call wagmi disconnect and post permit channel on disconnectWallet', () => {
    const mockConnection = createMockConnectionContext({ __ctxId: CTX_ID })

    const { result } = renderHook(() => useConnect(), {
      wrapper: createConnectionWrapper(mockConnection),
    })

    act(() => {
      result.current.disconnectWallet()
    })

    expect(mockDisconnect).toHaveBeenCalled()
    expect(mocked(postWalletDisconnectedToPermitChannel)).toHaveBeenCalled()
  })

  it('should clear error via clearError', async () => {
    const mockConnection = createMockConnectionContext({
      __ctxId: CTX_ID,
      connect: createMockConnectRejecting(new Error('fail')),
    })
    const connector = createTestConnector({ id: 'mock', name: 'Mock' })

    const { result } = renderHook(() => useConnect(), {
      wrapper: createConnectionWrapper(mockConnection),
    })

    await act(async () => {
      await result.current.connectWallet(connector)
    })
    expect(result.current.error).not.toBeNull()

    act(() => {
      result.current.clearError()
    })
    expect(result.current.error).toBeNull()
  })

  it('should expose isPending from connection status', () => {
    const mockConnection = createMockConnectionContext({
      __ctxId: CTX_ID,
      mutationStatus: 'pending',
    })

    const { result } = renderHook(() => useConnect(), {
      wrapper: createConnectionWrapper(mockConnection),
    })

    expect(result.current.isPending).toBe(true)
  })
})
