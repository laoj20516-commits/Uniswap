// @ts-nocheck — @jest/globals 下 jest.fn()/mock 推断过严
/**
 * swapService unit tests (gas estimation)
 *
 * 使用后端 utils/rpc 的 provider 注入（setRpcProviderOverride / clearRpcProviderOverride），
 * 不 mock rpc 模块，保证走真实 getRpcProviderByChainId 逻辑。
 *
 * Run: yarn test --testPathPattern="swapService.test"
 */

/* eslint-disable @typescript-eslint/no-explicit-any */

jest.mock('../../../services/quoteService.addresses.js', () => ({
  __esModule: true,
  ...jest.requireActual('../../../services/quoteService.addresses.js'),
  getChainAddresses: jest.fn().mockResolvedValue({ reactor: null }),
  getActualChainIdForWormholeToken: jest.fn(),
}))

jest.mock('../../../services/quoteService.blockchain.js', () => ({
  __esModule: true,
  ...jest.requireActual('../../../services/quoteService.blockchain.js'),
  getGasPrice: jest.fn(),
}))

import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals'

import { BigNumber } from '@ethersproject/bignumber'
import { getChainAddresses } from '../../../services/quoteService.addresses.js'
import { getGasPrice } from '../../../services/quoteService.blockchain.js'
import * as swapServiceConfig from '../config/swapServiceConfig.js'
import {
  setRpcProviderOverride,
  clearRpcProviderOverride,
} from '../../../utils/rpc.js'
import {
  createSwapService,
  generateGasEstimates,
  getGasEstimatesForClassicQuote,
  DEFAULT_GAS_STRATEGY,
} from './swapService.js'
import { UNCONNECTED_ADDRESS } from '../../../constants/chainAddresses.js'
import { ISwapRouter02_INTERFACE, resolveSwapRouter02Address } from '../contracts/swapContractEncoding.js'

import type { TransactionRequest } from '../../../types/tradingApi.js'
import type { ClassicQuote } from '../../../types/tradingApi.js'

type GasStrategy = import('./swapService.js').GasStrategy

const mockGetChainAddresses = getChainAddresses as jest.MockedFunction<typeof getChainAddresses>
const mockGetGasPriceFromBlockchain = getGasPrice as jest.MockedFunction<typeof getGasPrice>

const TEST_SWAP_ROUTER02_MULTICALL = ISwapRouter02_INTERFACE.encodeFunctionData('multicall(uint256,bytes[])', [
  2000000000,
  [],
])
const TEST_SWAP_ROUTER02_ADDRESS = resolveSwapRouter02Address(1)

const TEST_SWAP_SERVICE_CONFIG: swapServiceConfig.SwapServiceConfig = {
  enableSimulation: true,
  enableGasPriceRefresh: false,
  gasPriceMultiplier: 1.2,
  transactionTimeout: 30000,
  maxGasLimit: '500000',
  enablePermitValidation: true,
}

describe('swapService (gas)', () => {
  const chainId = 1
  /** Real-wallet-shaped sender (not a quote probe `0x000…` address). */
  const fromAddress = '0x1234567890123456789012345678901234567890'
  const dummyTransaction: TransactionRequest = {
    to: '0x0000000000000000000000000000000000000002',
    from: fromAddress,
    data: '0x',
    value: '0',
    chainId: 1,
  }

  let mockEstimateGas: ReturnType<typeof jest.fn>
  let mockCall: ReturnType<typeof jest.fn>
  let mockGetGasPrice: ReturnType<typeof jest.fn>
  let mockGetFeeData: ReturnType<typeof jest.fn>

  beforeEach(() => {
    delete process.env.QUOTE_USE_SUBGRAPH_FIRST
    delete process.env.QUOTE_SKIP_SWAP_GAS_SIMULATION
    delete process.env.USE_LOCAL_ONLY
    delete process.env.QUOTE_LOCAL_SKIP_GAS_PROBE
    delete process.env.REACT_APP_LOCAL_ANVIL_FORK
    delete process.env.RPC_LOCAL_NODE_EXCLUSIVE
    mockGetChainAddresses.mockReset()
    mockGetChainAddresses.mockResolvedValue({ reactor: null })
    mockGetGasPriceFromBlockchain.mockResolvedValue(BigNumber.from('30000000000'))
    jest.spyOn(swapServiceConfig, 'loadSwapServiceConfig').mockReturnValue(TEST_SWAP_SERVICE_CONFIG)
    mockEstimateGas = jest.fn()
    mockCall = jest.fn()
    mockGetGasPrice = jest.fn()
    mockGetFeeData = jest.fn()
    mockEstimateGas.mockResolvedValue(BigNumber.from(200000))
    mockCall.mockRejectedValue(new Error('Insufficient funds for gas * price + value'))
    mockGetGasPrice.mockResolvedValue(BigNumber.from('30000000000'))
    mockGetFeeData.mockResolvedValue({ maxFeePerGas: null, maxPriorityFeePerGas: null })

    const mockProvider = {
      estimateGas: mockEstimateGas,
      call: mockCall,
      getGasPrice: mockGetGasPrice,
      getFeeData: mockGetFeeData,
    }
    setRpcProviderOverride(chainId, mockProvider)
  })

  afterEach(() => {
    clearRpcProviderOverride()
    jest.restoreAllMocks()
  })

  describe('generateGasEstimates', () => {
    it('should return empty array when gasStrategies is empty', async () => {
      const result = await generateGasEstimates(
        dummyTransaction,
        fromAddress,
        chainId,
        []
      )
      expect(result).toEqual([])
      expect(mockEstimateGas).not.toHaveBeenCalled()
    })

    it('should return legacy gas estimates when chain does not support EIP-1559', async () => {
      const strategies: GasStrategy[] = [DEFAULT_GAS_STRATEGY]
      const result = await generateGasEstimates(
        dummyTransaction,
        fromAddress,
        chainId,
        strategies
      )
      expect(result).toHaveLength(1)
      expect(result[0]).toHaveProperty('gasFee')
      expect(result[0]).toHaveProperty('gasLimit')
      expect(result[0]).toHaveProperty('gasPrice')
      expect(result[0].type).toBe('legacy')
      expect(mockEstimateGas).toHaveBeenCalledTimes(1)
      expect(mockGetGasPrice).toHaveBeenCalled()
    })

    it('should return one estimate per strategy', async () => {
      const strategies: GasStrategy[] = [
        DEFAULT_GAS_STRATEGY,
        { ...DEFAULT_GAS_STRATEGY, limitInflationFactor: 1.2 },
      ]
      const result = await generateGasEstimates(
        dummyTransaction,
        fromAddress,
        chainId,
        strategies
      )
      expect(result).toHaveLength(2)
      expect(mockEstimateGas).toHaveBeenCalledTimes(1)
    })

    it('should return empty array when provider.estimateGas fails', async () => {
      mockEstimateGas.mockRejectedValueOnce(new Error('RPC error'))
      const result = await generateGasEstimates(
        dummyTransaction,
        fromAddress,
        chainId,
        [DEFAULT_GAS_STRATEGY]
      )
      expect(result).toEqual([])
    })
  })

  describe('getGasEstimatesForClassicQuote', () => {
    it('should return empty array when gasStrategies is empty', async () => {
      const quote = {
        route: [],
        routeString: 'ETH -> USDC',
        swapper: fromAddress,
        input: { token: '0x0000000000000000000000000000000000000000', amount: '1000000000000000000' },
        output: { token: '0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48', amount: '2000000000' },
      } as ClassicQuote

      const result = await getGasEstimatesForClassicQuote(quote, fromAddress, chainId, [])
      expect(result).toEqual([])
    })

    it('should return array (possibly empty) when build fails or succeeds', async () => {
      const quote = {
        route: [],
        routeString: 'ETH -> USDC',
        swapper: fromAddress,
        input: { token: '0x0000000000000000000000000000000000000000', amount: '1000000000000000000' },
        output: { token: '0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48', amount: '2000000000' },
      } as ClassicQuote

      const result = await getGasEstimatesForClassicQuote(
        quote,
        fromAddress,
        chainId,
        [DEFAULT_GAS_STRATEGY]
      )
      expect(Array.isArray(result)).toBe(true)
      expect(result.length).toBeGreaterThanOrEqual(0)
    })

    it('should use SOR fallback (gasUseEstimate×1.2 + getFeeData) for probe sender under subgraph-first', async () => {
      process.env.USE_LOCAL_ONLY = 'false'
      process.env.QUOTE_USE_SUBGRAPH_FIRST = 'true'

      const probeSender = '0x0000000000000000000000000000000000000002'
      const quote = {
        chainId: 1,
        route: [],
        routeString: 'WETH -> USDC',
        swapper: probeSender,
        input: {
          token: '0xC02aaA39b223FE8D0A0e5C4F27eAD9083C756Cc2',
          amount: '1000000000000000000',
        },
        output: {
          token: '0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48',
          amount: '3000000000',
        },
        methodParameters: {
          calldata: TEST_SWAP_ROUTER02_MULTICALL,
          value: '0',
          to: TEST_SWAP_ROUTER02_ADDRESS,
        },
        gasUseEstimate: '250000',
        gasPrice: '30000000000',
      } as ClassicQuote

      const result = await getGasEstimatesForClassicQuote(
        quote,
        probeSender,
        chainId,
        [DEFAULT_GAS_STRATEGY]
      )

      expect(mockEstimateGas).not.toHaveBeenCalled()
      expect(mockGetFeeData).toHaveBeenCalled()
      expect(result).toHaveLength(1)
      expect(result[0]).toHaveProperty('gasFee')
      const sorInflated = BigNumber.from(250_000).mul(120).div(100)
      const strategyInflated = sorInflated
        .mul(Math.floor(DEFAULT_GAS_STRATEGY.limitInflationFactor * 100))
        .div(100)
      expect(BigNumber.from((result[0] as { gasLimit: string }).gasLimit)).toEqual(strategyInflated)
    })

    it('should call estimateGas for real wallet under subgraph-first', async () => {
      process.env.USE_LOCAL_ONLY = 'false'
      process.env.QUOTE_USE_SUBGRAPH_FIRST = 'true'

      mockGetChainAddresses.mockResolvedValue({
        reactor: '0x0000000000000000000000000000000000000d02',
      })

      const quote = {
        chainId: 1,
        route: [],
        routeString: 'WETH -> USDC',
        swapper: fromAddress,
        input: {
          token: '0xC02aaA39b223FE8D0A0e5C4F27eAD9083C756Cc2',
          amount: '1000000000000000000',
        },
        output: {
          token: '0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48',
          amount: '3000000000',
        },
        methodParameters: {
          calldata: TEST_SWAP_ROUTER02_MULTICALL,
          value: '0',
          to: TEST_SWAP_ROUTER02_ADDRESS,
        },
        gasUseEstimate: '250000',
        gasPrice: '30000000000',
      } as ClassicQuote

      await getGasEstimatesForClassicQuote(quote, fromAddress, chainId, [DEFAULT_GAS_STRATEGY])

      expect(mockEstimateGas).toHaveBeenCalledTimes(1)
    })

    it('should fill gasEstimates from quote gasUseEstimate when estimateGas fails', async () => {
      mockGetChainAddresses.mockResolvedValue({
        reactor: '0x0000000000000000000000000000000000000d02',
      })
      mockEstimateGas.mockRejectedValueOnce(new Error('execution reverted'))

      const quote = {
        chainId: 1,
        route: [],
        routeString: 'WETH -> USDC',
        swapper: fromAddress,
        input: {
          token: '0xC02aaA39b223FE8D0A0e5C4F27eAD9083C756Cc2',
          amount: '1000000000000000000',
        },
        output: {
          token: '0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48',
          amount: '3000000000',
        },
        methodParameters: {
          calldata: TEST_SWAP_ROUTER02_MULTICALL,
          value: '0',
          to: TEST_SWAP_ROUTER02_ADDRESS,
        },
        gasUseEstimate: '250000',
        gasPrice: '30000000000',
      } as ClassicQuote

      const result = await getGasEstimatesForClassicQuote(
        quote,
        fromAddress,
        chainId,
        [DEFAULT_GAS_STRATEGY]
      )
      expect(mockEstimateGas).toHaveBeenCalledTimes(1)
      expect(result).toHaveLength(1)
      expect(result[0]).toHaveProperty('gasFee')
      expect(result[0]).toHaveProperty('gasLimit')
      const sorInflated = BigNumber.from(250_000).mul(120).div(100)
      const strategyInflated = sorInflated
        .mul(Math.floor(DEFAULT_GAS_STRATEGY.limitInflationFactor * 100))
        .div(100)
      expect(BigNumber.from((result[0] as { gasLimit: string }).gasLimit)).toEqual(strategyInflated)
    })

    /**
     * 集成层回归：sender 为 UNCONNECTED_ADDRESS（未连接钱包 / quote-only 请求）时
     *   1) `generateGasEstimates` 事前短路，**绝不**调用 `provider.estimateGas`
     *   2) `getGasEstimatesForClassicQuote` 走 SOR 兜底：gasUseEstimate×1.2 + getFeeData
     */
    it('should skip estimateGas and use SOR fallback when sender is UNCONNECTED_ADDRESS', async () => {
      mockGetChainAddresses.mockResolvedValue({
        reactor: '0x0000000000000000000000000000000000000d02',
      })

      const quote = {
        chainId: 1,
        route: [],
        routeString: 'WETH -> USDC',
        swapper: UNCONNECTED_ADDRESS,
        input: {
          token: '0xC02aaA39b223FE8D0A0e5C4F27eAD9083C756Cc2',
          amount: '1000000000000000000',
        },
        output: {
          token: '0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48',
          amount: '3000000000',
        },
        methodParameters: {
          calldata: TEST_SWAP_ROUTER02_MULTICALL,
          value: '0',
          to: TEST_SWAP_ROUTER02_ADDRESS,
        },
        gasUseEstimate: '250000',
        gasPrice: '30000000000',
      } as ClassicQuote

      const result = await getGasEstimatesForClassicQuote(
        quote,
        UNCONNECTED_ADDRESS,
        chainId,
        [DEFAULT_GAS_STRATEGY]
      )

      // 关键断言：占位 sender 绝不触发 estimateGas
      expect(mockEstimateGas).not.toHaveBeenCalled()
      expect(mockGetFeeData).toHaveBeenCalled()

      // SOR 兜底路径仍然输出有效 gasEstimates
      expect(result).toHaveLength(1)
      expect(result[0]).toHaveProperty('gasFee')
      expect(result[0]).toHaveProperty('gasLimit')
      const sorInflated = BigNumber.from(250_000).mul(120).div(100)
      const strategyInflated = sorInflated
        .mul(Math.floor(DEFAULT_GAS_STRATEGY.limitInflationFactor * 100))
        .div(100)
      expect(BigNumber.from((result[0] as { gasLimit: string }).gasLimit)).toEqual(strategyInflated)
    })

    it('should build gasEstimates from quote fields for USD spot quote without executable calldata', async () => {
      const quote = {
        chainId: 1,
        route: [],
        routeString: '',
        swapper: UNCONNECTED_ADDRESS,
        input: {
          token: '0x8e870D67b041438CB6979c782171675D8Cbd1713',
          amount: '1000000',
        },
        output: {
          token: '0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48',
          amount: '1000000',
        },
        gasUseEstimate: '150000',
        gasPrice: '30000000000',
      } as ClassicQuote

      const result = await getGasEstimatesForClassicQuote(
        quote,
        UNCONNECTED_ADDRESS,
        chainId,
        [DEFAULT_GAS_STRATEGY],
        { isUsdSpotQuote: true }
      )

      expect(mockEstimateGas).not.toHaveBeenCalled()
      expect(result).toHaveLength(1)
      expect(result[0]).toHaveProperty('gasFee')
      expect(result[0]).toHaveProperty('gasLimit')
    })

    it('should also short-circuit when UNCONNECTED_ADDRESS is passed in lowercase (checksum-insensitive)', async () => {
      mockGetChainAddresses.mockResolvedValue({
        reactor: '0x0000000000000000000000000000000000000d02',
      })

      const senderLower = UNCONNECTED_ADDRESS.toLowerCase()
      const quote = {
        chainId: 1,
        route: [],
        routeString: 'WETH -> USDC',
        swapper: senderLower,
        input: {
          token: '0xC02aaA39b223FE8D0A0e5C4F27eAD9083C756Cc2',
          amount: '1000000000000000000',
        },
        output: {
          token: '0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48',
          amount: '3000000000',
        },
        methodParameters: {
          calldata: TEST_SWAP_ROUTER02_MULTICALL,
          value: '0',
          to: TEST_SWAP_ROUTER02_ADDRESS,
        },
        gasUseEstimate: '250000',
        gasPrice: '30000000000',
      } as ClassicQuote

      const result = await getGasEstimatesForClassicQuote(
        quote,
        senderLower,
        chainId,
        [DEFAULT_GAS_STRATEGY]
      )

      expect(mockEstimateGas).not.toHaveBeenCalled()
      expect(result).toHaveLength(1)
    })
  })

  describe('createSwapService (simulation)', () => {
    it('should skip eth_call simulation for UNCONNECTED_ADDRESS and still return swap tx', async () => {
      const quote = {
        chainId: 1,
        route: [],
        routeString: 'ETH -> USDC',
        swapper: UNCONNECTED_ADDRESS,
        input: {
          token: '0x0000000000000000000000000000000000000000',
          amount: '8000000000000000000',
        },
        output: {
          token: '0xdAC17F958D2ee523a2206206994597C13D831ec7',
          amount: '20000000000',
        },
        gasUseEstimate: '250000',
        gasPrice: '30000000000',
        universalRouter: {
          routerAddress: '0x66a9893cc07d91d95644aedd05d03f95e1dba8af',
          commands: '0x0b',
          inputs: ['0x'],
          deadline: 9999999999,
        },
      } as ClassicQuote

      const response = await createSwapService({
        quote,
        simulateTransaction: true,
      })

      expect(mockCall).not.toHaveBeenCalled()
      expect(response.swap).toBeDefined()
      expect(response.swap.to).toBe('0x66a9893cc07d91d95644aedd05d03f95e1dba8af')
      expect(response.swap.value).toBe('8000000000000000000')
      expect(response.swap.gasLimit).toBe('300000')
    })

    it('should encode Universal Router execute with CreateSwapRequest.deadline when provided', async () => {
      const { encodeUniversalRouterExecute } = await import('../contracts/swapContractEncoding.js')
      const { BigNumber } = await import('@ethersproject/bignumber')
      const quoteDeadline = 9999999999
      const requestDeadline = 1_700_000_060
      const quote = {
        chainId: 1,
        route: [],
        routeString: 'ETH -> USDC',
        swapper: UNCONNECTED_ADDRESS,
        input: {
          token: '0x0000000000000000000000000000000000000000',
          amount: '8000000000000000000',
        },
        output: {
          token: '0xdAC17F958D2ee523a2206206994597C13D831ec7',
          amount: '20000000000',
        },
        gasUseEstimate: '250000',
        gasPrice: '30000000000',
        universalRouter: {
          routerAddress: '0x66a9893cc07d91d95644aedd05d03f95e1dba8af',
          commands: '0x0b',
          inputs: ['0x'],
          deadline: quoteDeadline,
        },
      } as ClassicQuote

      const response = await createSwapService({
        quote,
        simulateTransaction: false,
        deadline: requestDeadline,
      })

      const expected = encodeUniversalRouterExecute('0x0b', ['0x'], BigNumber.from(requestDeadline))
      expect(response.swap.data).toBe(expected)
      expect(response.swap.data).not.toBe(
        encodeUniversalRouterExecute('0x0b', ['0x'], BigNumber.from(quoteDeadline)),
      )
    })

    it('should inflate gasLimit when PAY_PORTION is present (portion fee path)', async () => {
      const quote = {
        chainId: 1,
        route: [],
        routeString: 'ETH -> USDC',
        swapper: UNCONNECTED_ADDRESS,
        tradeType: 'EXACT_OUTPUT',
        input: {
          token: '0x0000000000000000000000000000000000000000',
          amount: '500000000000000',
        },
        output: {
          token: '0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48',
          amount: '1000000',
        },
        portionBips: 25,
        gasUseEstimate: '150000',
        gasPrice: '30000000000',
        universalRouter: {
          routerAddress: '0x66a9893cc07d91d95644aedd05d03f95e1dba8af',
          // WRAP + V3_EXACT_OUT + PAY_PORTION + SWEEP
          commands: '0x0b010604',
          inputs: ['0x', '0x', '0x', '0x'],
          deadline: 9999999999,
          value: '500000000000000',
        },
      } as ClassicQuote

      const response = await createSwapService({
        quote,
        simulateTransaction: false,
      })

      // (150000 + 50000) × 1.2 = 240000
      expect(response.swap.gasLimit).toBe('240000')
    })

    it('should fund msg.value from WRAP_ETH input when universalRouter.value is omitted (exact-out headroom)', async () => {
      const { defaultAbiCoder } = await import('@ethersproject/abi')
      const wrapAmount = '522127764127866' // quotedIn * 1.005 slippage headroom
      const wrapInput = defaultAbiCoder.encode(
        ['address', 'uint256'],
        ['0x0000000000000000000000000000000000000002', wrapAmount],
      )
      const quote = {
        chainId: 1,
        route: [],
        routeString: 'ETH -> USDC',
        swapper: UNCONNECTED_ADDRESS,
        tradeType: 'EXACT_OUTPUT',
        input: {
          token: '0x0000000000000000000000000000000000000000',
          amount: '519530113460961', // quoted amountIn without slippage — must NOT be used as value
        },
        output: {
          token: '0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48',
          amount: '1000000',
        },
        gasUseEstimate: '250000',
        gasPrice: '30000000000',
        universalRouter: {
          routerAddress: '0x66a9893cc07d91d95644aedd05d03f95e1dba8af',
          commands: '0x0b01',
          inputs: [wrapInput, '0x'],
          deadline: 9999999999,
          // value intentionally omitted — clients sometimes drop it from the quote round-trip
        },
      } as ClassicQuote

      const response = await createSwapService({
        quote,
        simulateTransaction: false,
      })

      expect(response.swap.value).toBe(wrapAmount)
    })

    it('should build SwapRouter02 tx from methodParameters.to (not reactor)', async () => {
      const quote = {
        chainId: 1,
        route: [],
        routeString: 'WETH -> USDC',
        swapper: UNCONNECTED_ADDRESS,
        input: {
          token: '0xC02aaA39b223FE8D0A0e5C4F27eAD9083C756Cc2',
          amount: '1000000000000000000',
        },
        output: {
          token: '0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48',
          amount: '3000000000',
        },
        gasUseEstimate: '250000',
        gasPrice: '30000000000',
        methodParameters: {
          calldata: TEST_SWAP_ROUTER02_MULTICALL,
          value: '0',
          to: TEST_SWAP_ROUTER02_ADDRESS,
        },
      } as ClassicQuote

      const response = await createSwapService({ quote, simulateTransaction: false })
      expect(response.swap.to).toBe(TEST_SWAP_ROUTER02_ADDRESS)
      expect(response.swap.data).toBe(TEST_SWAP_ROUTER02_MULTICALL)
    })
  })
})
