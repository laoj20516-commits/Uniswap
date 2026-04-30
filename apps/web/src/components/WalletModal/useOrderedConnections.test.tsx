import { useOrderedConnections } from 'components/WalletModal/useOrderedConnections'
import { useRecentConnectorId } from 'components/Web3Provider/constants'
import { useConnect } from 'hooks/useConnect'
import { mocked } from 'test-utils/mocked'
import { renderHookAndFlush } from 'test-utils/renderAndFlush'
import { createMockUseConnectWithConnectors } from 'test-utils/wagmiHookTestDoubles'
import {
  COINBASE_INJECTED_CONNECTOR,
  COINBASE_SDK_CONNECTOR,
  EMBEDDED_WALLET_CONNECTOR,
  INJECTED_CONNECTOR,
  METAMASK_INJECTED_CONNECTOR,
  UNISWAP_EXTENSION_CONNECTOR,
  UNISWAP_MOBILE_CONNECTOR,
  WALLET_CONNECT_CONNECTOR,
} from 'test-utils/wagmi/fixtures'
import { CONNECTION_PROVIDER_IDS } from 'uniswap/src/constants/web3'
import { useFeatureFlag } from 'uniswap/src/features/gating/hooks'

const UserAgentMock = jest.requireMock('utilities/src/platform')
jest.mock('utilities/src/platform', () => ({
  ...jest.requireActual('utilities/src/platform'),
}))

jest.mock('hooks/useConnect', () => ({
  ...jest.requireActual('hooks/useConnect'),
  useConnect: jest.fn(),
}))

jest.mock('components/Web3Provider/constants', () => ({
  ...jest.requireActual('components/Web3Provider/constants'),
  useRecentConnectorId: jest.fn(),
}))

jest.mock('uniswap/src/features/gating/hooks', () => ({
  useFeatureFlag: jest.fn(),
}))

const DEFAULT_CONNECTORS = [
  INJECTED_CONNECTOR,
  WALLET_CONNECT_CONNECTOR,
  COINBASE_SDK_CONNECTOR,
  METAMASK_INJECTED_CONNECTOR,
  EMBEDDED_WALLET_CONNECTOR,
]

describe('useOrderedConnections', () => {
  beforeEach(() => {
    UserAgentMock.isMobileWeb = false
    mocked(useConnect).mockReturnValue(
      createMockUseConnectWithConnectors(DEFAULT_CONNECTORS) as ReturnType<typeof useConnect>,
    )
    mocked(useFeatureFlag).mockReturnValue(false)
  })

  it('should return ordered connectors', async () => {
    const { result } = await renderHookAndFlush(() => useOrderedConnections())

    const expectedConnectors = [
      { id: CONNECTION_PROVIDER_IDS.METAMASK_RDNS },
      { id: CONNECTION_PROVIDER_IDS.WALLET_CONNECT_CONNECTOR_ID },
      { id: CONNECTION_PROVIDER_IDS.COINBASE_SDK_CONNECTOR_ID },
    ]

    result.current.forEach((connector, index) => {
      expect(connector.id).toEqual(expectedConnectors[index].id)
    })
    expect(result.current.length).toEqual(expectedConnectors.length)
  })

  it('should throw an error if expected connectors are missing', async () => {
    mocked(useConnect).mockReturnValue(
      createMockUseConnectWithConnectors([WALLET_CONNECT_CONNECTOR]) as ReturnType<typeof useConnect>,
    )
    jest.spyOn(console, 'error').mockImplementation(() => undefined)
    const { result } = await renderHookAndFlush(() => useOrderedConnections())
    expect(result.error?.message).toEqual('Expected connector injected missing from wagmi context.')
  })

  it('should place the most recent connector at the top of the list', async () => {
    mocked(useRecentConnectorId).mockReturnValue(
      CONNECTION_PROVIDER_IDS.WALLET_CONNECT_CONNECTOR_ID,
    )
    const { result } = await renderHookAndFlush(() => useOrderedConnections())

    const expectedConnectors = [
      { id: CONNECTION_PROVIDER_IDS.WALLET_CONNECT_CONNECTOR_ID },
      { id: CONNECTION_PROVIDER_IDS.METAMASK_RDNS },
      { id: CONNECTION_PROVIDER_IDS.COINBASE_SDK_CONNECTOR_ID },
    ]

    result.current.forEach((connector, index) => {
      expect(connector.id).toEqual(expectedConnectors[index].id)
    })
    expect(result.current.length).toEqual(expectedConnectors.length)
  })

  it('should return only injected connectors for in-wallet browsers', async () => {
    UserAgentMock.isMobileWeb = true
    const { result } = await renderHookAndFlush(() => useOrderedConnections())
    expect(result.current.length).toEqual(1)
    expect(result.current[0].id).toEqual(CONNECTION_PROVIDER_IDS.METAMASK_RDNS)
  })

  it('should include Coinbase injected connector for in-wallet Coinbase browser', async () => {
    UserAgentMock.isMobileWeb = true
    mocked(useConnect).mockReturnValue(
      createMockUseConnectWithConnectors([
        INJECTED_CONNECTOR,
        WALLET_CONNECT_CONNECTOR,
        COINBASE_SDK_CONNECTOR,
        COINBASE_INJECTED_CONNECTOR,
        EMBEDDED_WALLET_CONNECTOR,
      ]) as ReturnType<typeof useConnect>,
    )
    const { result } = await renderHookAndFlush(() => useOrderedConnections())
    expect(result.current.length).toEqual(1)
    expect(result.current[0].id).toEqual(CONNECTION_PROVIDER_IDS.COINBASE_RDNS)
  })

  it('should not return uniswap connections', async () => {
    mocked(useConnect).mockReturnValue(
      createMockUseConnectWithConnectors([
        ...DEFAULT_CONNECTORS,
        UNISWAP_EXTENSION_CONNECTOR,
      ]) as ReturnType<typeof useConnect>,
    )
    const { result } = await renderHookAndFlush(() => useOrderedConnections())

    const expectedConnectors = [
      { id: CONNECTION_PROVIDER_IDS.METAMASK_RDNS },
      { id: CONNECTION_PROVIDER_IDS.WALLET_CONNECT_CONNECTOR_ID },
      { id: CONNECTION_PROVIDER_IDS.COINBASE_SDK_CONNECTOR_ID },
    ]

    result.current.forEach((connector, index) => {
      expect(connector.id).toEqual(expectedConnectors[index].id)
    })
    expect(result.current.length).toEqual(expectedConnectors.length)
  })

  it('should include the fallback injected provider when no eip6963 injectors are present', async () => {
    window.ethereum = true as any
    mocked(useConnect).mockReturnValue(
      createMockUseConnectWithConnectors([
        UNISWAP_MOBILE_CONNECTOR,
        INJECTED_CONNECTOR,
        WALLET_CONNECT_CONNECTOR,
        COINBASE_SDK_CONNECTOR,
        EMBEDDED_WALLET_CONNECTOR,
      ]) as ReturnType<typeof useConnect>,
    )
    const { result } = await renderHookAndFlush(() => useOrderedConnections())
    const expectedConnectors = [
      { id: CONNECTION_PROVIDER_IDS.INJECTED_CONNECTOR_ID },
      { id: CONNECTION_PROVIDER_IDS.WALLET_CONNECT_CONNECTOR_ID },
      { id: CONNECTION_PROVIDER_IDS.COINBASE_SDK_CONNECTOR_ID },
    ]
    result.current.forEach((connector, index) => {
      expect(connector.id).toEqual(expectedConnectors[index].id)
    })
    expect(result.current.length).toEqual(expectedConnectors.length)
  })

  it('should include only the fallback injected provider when no eip6963 injectors are present on mobile', async () => {
    UserAgentMock.isMobileWeb = true
    window.ethereum = true as any
    mocked(useConnect).mockReturnValue(
      createMockUseConnectWithConnectors([
        INJECTED_CONNECTOR,
        WALLET_CONNECT_CONNECTOR,
        COINBASE_SDK_CONNECTOR,
        EMBEDDED_WALLET_CONNECTOR,
      ]) as ReturnType<typeof useConnect>,
    )
    const { result } = await renderHookAndFlush(() => useOrderedConnections())
    const expectedConnectors = [{ id: CONNECTION_PROVIDER_IDS.INJECTED_CONNECTOR_ID }]
    result.current.forEach((connector, index) => {
      expect(connector.id).toEqual(expectedConnectors[index].id)
    })
    expect(result.current.length).toEqual(expectedConnectors.length)
  })

  describe('with embedded wallet enabled', () => {
    beforeEach(() => {
      mocked(useFeatureFlag).mockReturnValue(true)
    })

    it('should show embedded wallet connector in primary view', async () => {
      const { result } = await renderHookAndFlush(() => useOrderedConnections())

      const expectedConnectors = [
        { id: CONNECTION_PROVIDER_IDS.METAMASK_RDNS },
        { id: CONNECTION_PROVIDER_IDS.EMBEDDED_WALLET_CONNECTOR_ID },
      ]

      result.current.forEach((connector, index) => {
        expect(connector.id).toEqual(expectedConnectors[index].id)
      })
      expect(result.current.length).toEqual(expectedConnectors.length)
    })

    it('should include recent mobile connectors in primary view', async () => {
      mocked(useRecentConnectorId).mockReturnValue(
        CONNECTION_PROVIDER_IDS.WALLET_CONNECT_CONNECTOR_ID,
      )
      const { result } = await renderHookAndFlush(() => useOrderedConnections())

      const expectedConnectors = [
        { id: CONNECTION_PROVIDER_IDS.WALLET_CONNECT_CONNECTOR_ID },
        { id: CONNECTION_PROVIDER_IDS.METAMASK_RDNS },
        { id: CONNECTION_PROVIDER_IDS.EMBEDDED_WALLET_CONNECTOR_ID },
      ]

      result.current.forEach((connector, index) => {
        expect(connector.id).toEqual(expectedConnectors[index].id)
      })
      expect(result.current.length).toEqual(expectedConnectors.length)
    })
  })

  describe('with showSecondaryConnectors', () => {
    beforeEach(() => {
      mocked(useFeatureFlag).mockReturnValue(true)
    })

    it('should show mobile connectors and filter out recent connector', async () => {
      mocked(useRecentConnectorId).mockReturnValue(
        CONNECTION_PROVIDER_IDS.WALLET_CONNECT_CONNECTOR_ID,
      )
      const { result } = await renderHookAndFlush(() =>
        useOrderedConnections({ showSecondaryConnectors: true }),
      )

      const expectedConnectors = [{ id: CONNECTION_PROVIDER_IDS.COINBASE_SDK_CONNECTOR_ID }]

      result.current.forEach((connector, index) => {
        expect(connector.id).toEqual(expectedConnectors[index].id)
      })
      expect(result.current.length).toEqual(expectedConnectors.length)
    })

    it('should show all mobile connectors when no recent connector', async () => {
      const { result } = await renderHookAndFlush(() =>
        useOrderedConnections({ showSecondaryConnectors: true }),
      )

      const expectedConnectors = [
        { id: CONNECTION_PROVIDER_IDS.WALLET_CONNECT_CONNECTOR_ID },
        { id: CONNECTION_PROVIDER_IDS.COINBASE_SDK_CONNECTOR_ID },
      ]

      result.current.forEach((connector, index) => {
        expect(connector.id).toEqual(expectedConnectors[index].id)
      })
      expect(result.current.length).toEqual(expectedConnectors.length)
    })
  })
})
