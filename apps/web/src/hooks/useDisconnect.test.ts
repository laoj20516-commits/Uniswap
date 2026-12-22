import { act } from '@testing-library/react'
import { useDisconnect } from 'hooks/useDisconnect'
import { mocked } from 'test-utils/mocked'
import { renderHookAndFlush } from 'test-utils/renderAndFlush'
import {
  createMockUseDisconnectIdle,
  createTestConnector,
} from 'test-utils/wagmiHookTestDoubles'
import { useWagmiDisconnect } from 'hooks/wagmiHooks'

jest.mock('hooks/wagmiHooks', () => ({
  ...jest.requireActual('hooks/wagmiHooks'),
  useWagmiDisconnect: jest.fn(),
}))

describe('useDisconnect', () => {
  const disconnect = jest.fn()
  const connectorA = createTestConnector({ id: 'connector-a', name: 'A' })
  const connectorB = createTestConnector({ id: 'connector-b', name: 'B' })

  beforeEach(() => {
    jest.clearAllMocks()
    mocked(useWagmiDisconnect).mockReturnValue(
      createMockUseDisconnectIdle({
        connectors: [connectorA, connectorB],
        disconnect,
      }),
    )
  })

  it('should call wagmi disconnect once per connector when using hook disconnect', async () => {
    const { result } = await renderHookAndFlush(() => useDisconnect())

    act(() => {
      result.current.disconnect()
    })

    expect(disconnect).toHaveBeenCalledTimes(2)
    expect(disconnect).toHaveBeenCalledWith({ connector: connectorA })
    expect(disconnect).toHaveBeenCalledWith({ connector: connectorB })
  })

  it('should still expose connectors from wagmi', async () => {
    const { result } = await renderHookAndFlush(() => useDisconnect())

    expect(result.current.connectors).toEqual([connectorA, connectorB])
  })
})
