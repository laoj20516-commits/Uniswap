import {
  getConnectorsToReconnect,
  getMountReconnectSettled,
  resetMountReconnectSettledForTests,
  settleMountReconnect,
  subscribeMountReconnectSettled,
} from 'connection/mountReconnect'
import { CONNECTION_PROVIDER_IDS } from 'uniswap/src/constants/web3'

describe('getConnectorsToReconnect', () => {
  const coinbase = { id: CONNECTION_PROVIDER_IDS.COINBASE_SDK_CONNECTOR_ID } as any
  const injected = { id: CONNECTION_PROVIDER_IDS.METAMASK_RDNS } as any
  const safe = { id: CONNECTION_PROVIDER_IDS.SAFE_CONNECTOR_ID } as any
  const connectors = [coinbase, injected, safe]

  it('should return empty when no recent connector and not iframed', () => {
    expect(
      getConnectorsToReconnect({
        recentConnectorId: undefined,
        isIframe: false,
        connectors,
      }),
    ).toEqual([])
  })

  it('should reconnect only the recent connector when present', () => {
    expect(
      getConnectorsToReconnect({
        recentConnectorId: CONNECTION_PROVIDER_IDS.COINBASE_SDK_CONNECTOR_ID,
        isIframe: false,
        connectors,
      }),
    ).toEqual([coinbase])
  })

  it('should include Safe when iframed even without recentConnectorId', () => {
    expect(
      getConnectorsToReconnect({
        recentConnectorId: undefined,
        isIframe: true,
        connectors,
      }),
    ).toEqual([safe])
  })

  it('should not duplicate Safe when it is already the recent connector', () => {
    expect(
      getConnectorsToReconnect({
        recentConnectorId: CONNECTION_PROVIDER_IDS.SAFE_CONNECTOR_ID,
        isIframe: true,
        connectors,
      }),
    ).toEqual([safe])
  })
})

describe('settleMountReconnect', () => {
  beforeEach(() => {
    resetMountReconnectSettledForTests()
  })

  it('should notify subscribers once when settled', () => {
    const listener = jest.fn()
    const unsubscribe = subscribeMountReconnectSettled(listener)
    expect(getMountReconnectSettled()).toBe(false)
    settleMountReconnect()
    expect(getMountReconnectSettled()).toBe(true)
    expect(listener).toHaveBeenCalledTimes(1)
    settleMountReconnect()
    expect(listener).toHaveBeenCalledTimes(1)
    unsubscribe()
  })
})
