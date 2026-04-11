import { renderHook, act } from '@testing-library/react'
import { useDisconnect } from 'hooks/useDisconnect'
import { mocked } from 'test-utils/mocked'
import {
  createMockUseDisconnectIdle,
  createTestConnector,
} from 'test-utils/wagmiHookTestDoubles'
import { useDisconnect as useDisconnectWagmi } from 'wagmi'

jest.mock('wagmi', () => {
  const actual = jest.requireActual<typeof import('wagmi')>('wagmi')
  return {
    ...actual,
    useDisconnect: jest.fn(),
  }
})

describe('useDisconnect', () => {
  const disconnect = jest.fn()
  const connectorA = createTestConnector({ id: 'connector-a', name: 'A' })
  const connectorB = createTestConnector({ id: 'connector-b', name: 'B' })

  beforeEach(() => {
    jest.clearAllMocks()
    mocked(useDisconnectWagmi).mockReturnValue(
      createMockUseDisconnectIdle({
        connectors: [connectorA, connectorB],
        disconnect,
      }),
    )
  })

  it('should call wagmi disconnect once per connector when using hook disconnect', () => {
    const { result } = renderHook(() => useDisconnect())

    act(() => {
      result.current.disconnect()
    })

    expect(disconnect).toHaveBeenCalledTimes(2)
    expect(disconnect).toHaveBeenCalledWith({ connector: connectorA })
    expect(disconnect).toHaveBeenCalledWith({ connector: connectorB })
  })

  it('should still expose connectors from wagmi', () => {
    const { result } = renderHook(() => useDisconnect())

    expect(result.current.connectors).toEqual([connectorA, connectorB])
  })
})
