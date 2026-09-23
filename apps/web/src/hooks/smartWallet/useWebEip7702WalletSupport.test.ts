import { CONNECTION_PROVIDER_IDS } from 'uniswap/src/constants/web3'
import { GetCapabilitiesStatus } from 'state/walletCapabilities/types'
import {
  isUniswapExtensionConnector,
  isWalletConnectConnector,
  resolveWebEip7702WalletSupport,
  walletClientSupportsSignAuthorization,
} from 'hooks/smartWallet/useWebEip7702WalletSupport'
import {
  createTestJsonRpcWalletClientWithExperimentalSignAuthorization,
  createTestJsonRpcWalletClientWithNoopRequest,
  createTestLocalWalletClient,
  TEST_JSON_RPC_EOA,
} from 'uniswap/src/features/smartWallet/eip7702/walletClientTestDoubles'

describe('useWebEip7702WalletSupport helpers', () => {
  describe('isWalletConnectConnector', () => {
    it('should return true for WalletConnect connector ids', () => {
      expect(isWalletConnectConnector(CONNECTION_PROVIDER_IDS.WALLET_CONNECT_CONNECTOR_ID)).toBe(true)
      expect(isWalletConnectConnector(CONNECTION_PROVIDER_IDS.UNISWAP_WALLET_CONNECT_CONNECTOR_ID)).toBe(true)
    })

    it('should return false for injected connector id', () => {
      expect(isWalletConnectConnector(CONNECTION_PROVIDER_IDS.INJECTED_CONNECTOR_ID)).toBe(false)
    })
  })

  describe('isUniswapExtensionConnector', () => {
    it('should return true for Uniswap extension connector id', () => {
      expect(isUniswapExtensionConnector(CONNECTION_PROVIDER_IDS.UNISWAP_EXTENSION_RDNS)).toBe(true)
    })
  })

  describe('resolveWebEip7702WalletSupport', () => {
    it('should block injected MetaMask when capabilities do not advertise EIP-7702', () => {
      const result = resolveWebEip7702WalletSupport({
        chainId: 1,
        address: TEST_JSON_RPC_EOA,
        connector: { id: CONNECTION_PROVIDER_IDS.INJECTED_CONNECTOR_ID, type: 'injected' },
        forceDisableCapabilities: false,
        getCapabilitiesStatus: GetCapabilitiesStatus.Unsupported,
        capabilitiesByChain: {},
        walletClient: createTestJsonRpcWalletClientWithNoopRequest(),
      })

      expect(result.supportsEip7702Signing).toBe(false)
      expect(result.isCheckingSupport).toBe(false)
      expect(result.unsupportedReason).toContain('EIP-7702')
    })

    it('should allow Uniswap extension without wallet_getCapabilities', () => {
      const result = resolveWebEip7702WalletSupport({
        chainId: 1,
        address: TEST_JSON_RPC_EOA,
        connector: { id: CONNECTION_PROVIDER_IDS.UNISWAP_EXTENSION_RDNS },
        forceDisableCapabilities: false,
        getCapabilitiesStatus: GetCapabilitiesStatus.Unsupported,
        capabilitiesByChain: {},
        walletClient: undefined,
      })

      expect(result).toEqual({
        supportsEip7702Signing: true,
        isCheckingSupport: false,
        unsupportedReason: undefined,
      })
    })

    it('should allow injected wallets that advertise eip7702 capability', () => {
      const result = resolveWebEip7702WalletSupport({
        chainId: 1,
        address: TEST_JSON_RPC_EOA,
        connector: { id: CONNECTION_PROVIDER_IDS.INJECTED_CONNECTOR_ID, type: 'injected' },
        forceDisableCapabilities: false,
        getCapabilitiesStatus: GetCapabilitiesStatus.Supported,
        capabilitiesByChain: { '0x1': { eip7702: { status: 'supported' } } },
        walletClient: undefined,
      })

      expect(result).toEqual({
        supportsEip7702Signing: true,
        isCheckingSupport: false,
        unsupportedReason: undefined,
      })
    })

    it('should block WalletConnect when capabilities are unsupported', () => {
      const result = resolveWebEip7702WalletSupport({
        chainId: 1,
        address: TEST_JSON_RPC_EOA,
        connector: { id: CONNECTION_PROVIDER_IDS.WALLET_CONNECT_CONNECTOR_ID },
        forceDisableCapabilities: false,
        getCapabilitiesStatus: GetCapabilitiesStatus.Unsupported,
        capabilitiesByChain: {},
        walletClient: undefined,
      })

      expect(result.supportsEip7702Signing).toBe(false)
      expect(result.unsupportedReason).toContain('WalletConnect')
    })

    it('should stay in checking state while getCapabilities is unknown', () => {
      const result = resolveWebEip7702WalletSupport({
        chainId: 1,
        address: TEST_JSON_RPC_EOA,
        connector: { id: CONNECTION_PROVIDER_IDS.INJECTED_CONNECTOR_ID, type: 'injected' },
        forceDisableCapabilities: false,
        getCapabilitiesStatus: GetCapabilitiesStatus.Unknown,
        capabilitiesByChain: {},
        walletClient: undefined,
      })

      expect(result).toEqual({
        supportsEip7702Signing: false,
        isCheckingSupport: true,
        unsupportedReason: undefined,
      })
    })
  })

  describe('walletClientSupportsSignAuthorization', () => {
    it('should detect signAuthorization on account', () => {
      expect(walletClientSupportsSignAuthorization(createTestLocalWalletClient())).toBe(true)
    })

    it('should detect experimental_signAuthorization on account', () => {
      expect(
        walletClientSupportsSignAuthorization(createTestJsonRpcWalletClientWithExperimentalSignAuthorization()),
      ).toBe(true)
    })
  })
})
