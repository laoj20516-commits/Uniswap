import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals'
import { OFFICIAL_CALIBUR_DELEGATION_ADDRESS } from '../../../../../packages/uniswap/src/constants/caliburDeployments.js'
import type { WalletCheckDelegationRequestBody } from '../../../types/tradingApi.js'
import { clearRpcProviderOverride, setRpcProviderOverride } from '../../../utils/rpc.js'
import { UNISWAP_DELEGATION_ID } from '../config/delegationConfig.js'

jest.mock('@ethersproject/contracts', () => ({
  Contract: jest.fn(),
}))

import { Contract } from '@ethersproject/contracts'
import {
  CHECK_DELEGATION_RPC_TIMEOUT_DEFAULT_MS,
  resolveCheckDelegationRpcTimeoutMs,
  walletCheckDelegationService,
} from './walletCheckDelegationService.js'

type MockContractCtor = jest.Mock

const mockDelegation = jest.fn<(wallet: string, id: string) => Promise<string>>()
let mockContractCtor: MockContractCtor

const WALLET = '0x23618e81E3f5cdF7f54C3d65f7FBc0aBf5B21E8f'
const UNISWAP_DELEGATION = OFFICIAL_CALIBUR_DELEGATION_ADDRESS
const REGISTRY_ADDRESS = '0x1111111111111111111111111111111111111111'
const MAINNET_CHAIN_IDS: WalletCheckDelegationRequestBody['chainIds'] = [1]

describe('walletCheckDelegationService', () => {
  const envSnapshot: Record<string, string | undefined> = {}

  beforeEach(() => {
    // @ts-expect-error — Jest 替换后的 Contract 构造函数
    mockContractCtor = Contract
    mockContractCtor.mockImplementation(() => ({
      delegation: (wallet: string, id: string) => mockDelegation(wallet, id),
    }))
    mockDelegation.mockReset()
  })

  afterEach(() => {
    clearRpcProviderOverride()
    for (const [key, value] of Object.entries(envSnapshot)) {
      if (value === undefined) {
        delete process.env[key]
      } else {
        process.env[key] = value
      }
      delete envSnapshot[key]
    }
  })

  function setEnvForTest(key: string, value: string | undefined): void {
    if (!(key in envSnapshot)) {
      envSnapshot[key] = process.env[key]
    }
    if (value === undefined) {
      delete process.env[key]
    } else {
      process.env[key] = value
    }
  }

  it('should omit chain from response when eth_getCode fails instead of returning not delegated', async () => {
    setRpcProviderOverride(1, {
      getCode: async () => {
        throw new Error('RPC timeout')
      },
    })

    const response = await walletCheckDelegationService({
      walletAddresses: [WALLET],
      chainIds: MAINNET_CHAIN_IDS,
    })

    const walletMap = response.delegationDetails?.[WALLET.toLowerCase()]
    expect(walletMap).toEqual({})
    expect(mockDelegation).not.toHaveBeenCalled()
  })

  it('should default per-chain RPC budget under the HTTP slow-warn threshold', () => {
    setEnvForTest('CHECK_DELEGATION_RPC_TIMEOUT_MS', undefined)
    setEnvForTest('PLAYWRIGHT_E2E', undefined)
    setEnvForTest('IS_E2E_TEST', undefined)
    expect(resolveCheckDelegationRpcTimeoutMs()).toBe(CHECK_DELEGATION_RPC_TIMEOUT_DEFAULT_MS)
    expect(CHECK_DELEGATION_RPC_TIMEOUT_DEFAULT_MS).toBeLessThan(5_000)
  })

  it('should omit chain when eth_getCode hangs past CHECK_DELEGATION_RPC_TIMEOUT_MS', async () => {
    setEnvForTest('CHECK_DELEGATION_RPC_TIMEOUT_MS', '40')
    setRpcProviderOverride(1, {
      getCode: () => new Promise(() => {
        /* never resolves — simulates hung public RPC */
      }),
    })

    const started = Date.now()
    const response = await walletCheckDelegationService({
      walletAddresses: [WALLET],
      chainIds: MAINNET_CHAIN_IDS,
    })
    const elapsed = Date.now() - started

    expect(response.delegationDetails?.[WALLET.toLowerCase()]).toEqual({})
    expect(elapsed).toBeLessThan(2_000)
    expect(resolveCheckDelegationRpcTimeoutMs()).toBe(40)
  })

  it('should omit non-loopback chains in exclusive Anvil mode without waiting on eth_getCode', async () => {
    setEnvForTest('REACT_APP_LOCAL_ANVIL_FORK', 'true')
    setEnvForTest('RPC_LOCAL_NODE_EXCLUSIVE', '1')
    setEnvForTest('RPC_LOCAL_NODE_URL', 'http://127.0.0.1:8545')
    // Match start-backend-e2e: do not inherit .env.defaults Base :8546 loopback pin.
    setEnvForTest('REACT_APP_LOCAL_ANVIL_RPC_8453', '')
    const getCode = jest.fn(async () => '0x')
    setRpcProviderOverride(8453, { getCode })

    const started = Date.now()
    const response = await walletCheckDelegationService({
      walletAddresses: [WALLET],
      chainIds: [8453],
    })

    expect(response.delegationDetails?.[WALLET.toLowerCase()]).toEqual({})
    expect(getCode).not.toHaveBeenCalled()
    expect(Date.now() - started).toBeLessThan(500)
  })

  it('should omit non-loopback chains in exclusive Anvil mode without waiting on public RPC', async () => {
    setEnvForTest('REACT_APP_LOCAL_ANVIL_FORK', 'true')
    setEnvForTest('RPC_LOCAL_NODE_EXCLUSIVE', '1')
    setEnvForTest('RPC_LOCAL_NODE_URL', 'http://127.0.0.1:8545')

    const getCode = jest.fn(async () => '0x')
    setRpcProviderOverride(1, { getCode })
    setRpcProviderOverride(8453, {
      getCode: async () => {
        throw new Error('Base public RPC must not be called in exclusive Anvil mode')
      },
    })

    const started = Date.now()
    const response = await walletCheckDelegationService({
      walletAddresses: [WALLET],
      chainIds: [1, 8453],
    })
    const elapsed = Date.now() - started

    expect(elapsed).toBeLessThan(1_000)
    expect(getCode).toHaveBeenCalled()
    const walletMap = response.delegationDetails?.[WALLET.toLowerCase()]
    expect(walletMap?.['1']).toEqual({
      isWalletDelegatedToUniswap: false,
      currentDelegationAddress: null,
      latestDelegationAddress: UNISWAP_DELEGATION,
    })
    expect(walletMap?.['8453']).toBeUndefined()
  })

  it('should omit Zora in exclusive Anvil mode without waiting on public eth_getCode', async () => {
    setEnvForTest('REACT_APP_LOCAL_ANVIL_FORK', 'true')
    setEnvForTest('RPC_LOCAL_NODE_EXCLUSIVE', '1')
    setEnvForTest('RPC_LOCAL_NODE_URL', 'http://127.0.0.1:8545')
    setEnvForTest('RPC_URL_7777777', 'https://rpc.zora.energy/')

    const getCode = jest.fn(async () => {
      throw new Error('Zora public RPC must not be called in exclusive Anvil mode')
    })
    setRpcProviderOverride(7777777, { getCode })

    const started = Date.now()
    const response = await walletCheckDelegationService({
      walletAddresses: [WALLET],
      chainIds: [7777777],
    })

    expect(Date.now() - started).toBeLessThan(500)
    expect(getCode).not.toHaveBeenCalled()
    expect(response.delegationDetails?.[WALLET.toLowerCase()]).toEqual({})
  })

  it('should omit unsupported chain without RPC and still return results for supported chains', async () => {
    const impl = UNISWAP_DELEGATION.toLowerCase().replace(/^0x/, '')
    setRpcProviderOverride(1, {
      getCode: async () => `0xef0100${impl}`,
    })
    // No override and no RPC URL for this synthetic chain — must omit, not 501 the whole request.
    const unsupportedChainId = 9_999_990_01

    const response = await walletCheckDelegationService({
      walletAddresses: [WALLET],
      // Synthetic id is intentionally outside the ChainId enum — service must omit, not 501.
      chainIds: [1, unsupportedChainId] as WalletCheckDelegationRequestBody['chainIds'],
    })

    const walletMap = response.delegationDetails?.[WALLET.toLowerCase()]
    expect(walletMap?.['1']).toEqual({
      isWalletDelegatedToUniswap: true,
      currentDelegationAddress: UNISWAP_DELEGATION.toLowerCase(),
      latestDelegationAddress: UNISWAP_DELEGATION,
    })
    expect(walletMap?.[String(unsupportedChainId)]).toBeUndefined()
  })

  it('should return delegated when eth_getCode returns EIP-7702 designator bytecode', async () => {
    const impl = UNISWAP_DELEGATION.toLowerCase().replace(/^0x/, '')
    setRpcProviderOverride(1, {
      getCode: async () => `0xef0100${impl}`,
    })

    const response = await walletCheckDelegationService({
      walletAddresses: [WALLET],
      chainIds: MAINNET_CHAIN_IDS,
    })

    expect(response.delegationDetails?.[WALLET.toLowerCase()]?.['1']).toEqual({
      isWalletDelegatedToUniswap: true,
      currentDelegationAddress: UNISWAP_DELEGATION.toLowerCase(),
      latestDelegationAddress: UNISWAP_DELEGATION,
    })
    expect(mockDelegation).not.toHaveBeenCalled()
  })

  it('should prefer delegation registry result when DELEGATION_REGISTRY_{chainId} is configured', async () => {
    setEnvForTest('DELEGATION_REGISTRY_1', REGISTRY_ADDRESS)
    mockDelegation.mockResolvedValue(UNISWAP_DELEGATION)

    setRpcProviderOverride(1, {
      getCode: async () => {
        throw new Error('getCode should not run when registry returns a delegate')
      },
    })

    const response = await walletCheckDelegationService({
      walletAddresses: [WALLET],
      chainIds: MAINNET_CHAIN_IDS,
    })

    expect(mockDelegation).toHaveBeenCalledWith(WALLET, UNISWAP_DELEGATION_ID)
    expect(response.delegationDetails?.[WALLET.toLowerCase()]?.['1']).toEqual({
      isWalletDelegatedToUniswap: true,
      currentDelegationAddress: UNISWAP_DELEGATION.toLowerCase(),
      latestDelegationAddress: UNISWAP_DELEGATION,
    })
  })

  it('should fall back to eth_getCode when registry is configured but delegation lookup fails', async () => {
    setEnvForTest('DELEGATION_REGISTRY_1', REGISTRY_ADDRESS)
    mockDelegation.mockRejectedValue(new Error('registry reverted'))

    const impl = UNISWAP_DELEGATION.toLowerCase().replace(/^0x/, '')
    setRpcProviderOverride(1, {
      getCode: async () => `0xef0100${impl}`,
    })

    const response = await walletCheckDelegationService({
      walletAddresses: [WALLET],
      chainIds: MAINNET_CHAIN_IDS,
    })

    expect(mockDelegation).toHaveBeenCalled()
    expect(response.delegationDetails?.[WALLET.toLowerCase()]?.['1']).toEqual({
      isWalletDelegatedToUniswap: true,
      currentDelegationAddress: UNISWAP_DELEGATION.toLowerCase(),
      latestDelegationAddress: UNISWAP_DELEGATION,
    })
  })
})
