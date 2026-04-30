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

import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals'

import { BigNumber } from '@ethersproject/bignumber'
import { getChainAddresses } from '../../../services/quoteService.addresses.js'
import {
  setRpcProviderOverride,
  clearRpcProviderOverride,
} from '../../../utils/rpc.js'
import {
  generateGasEstimates,
  getGasEstimatesForClassicQuote,
  DEFAULT_GAS_STRATEGY,
} from './swapService.js'
import { UNCONNECTED_ADDRESS } from '../../../constants/chainAddresses.js'

import type { TransactionRequest } from '../../../types/tradingApi.js'
import type { ClassicQuote } from '../../../types/tradingApi.js'

type GasStrategy = import('./swapService.js').GasStrategy

const mockGetChainAddresses = getChainAddresses as jest.MockedFunction<typeof getChainAddresses>

describe('swapService (gas)', () => {
  const chainId = 1
  const fromAddress = '0x0000000000000000000000000000000000000001'
  const dummyTransaction: TransactionRequest = {
    to: '0x0000000000000000000000000000000000000002',
    from: fromAddress,
    data: '0x',
    value: '0',
    chainId: 1,
  }

  let mockEstimateGas: ReturnType<typeof jest.fn>
  let mockGetGasPrice: ReturnType<typeof jest.fn>
  let mockGetFeeData: ReturnType<typeof jest.fn>

  beforeEach(() => {
    mockGetChainAddresses.mockReset()
    mockGetChainAddresses.mockResolvedValue({ reactor: null })
    mockEstimateGas = jest.fn()
    mockGetGasPrice = jest.fn()
    mockGetFeeData = jest.fn()
    mockEstimateGas.mockResolvedValue(BigNumber.from(200000))
    mockGetGasPrice.mockResolvedValue(BigNumber.from('30000000000'))
    mockGetFeeData.mockResolvedValue({ maxFeePerGas: null, maxPriorityFeePerGas: null })

    const mockProvider = {
      estimateGas: mockEstimateGas,
      getGasPrice: mockGetGasPrice,
      getFeeData: mockGetFeeData,
    }
    setRpcProviderOverride(chainId, mockProvider)
  })

  afterEach(() => {
    clearRpcProviderOverride()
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
      } as unknown as ClassicQuote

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
      } as unknown as ClassicQuote

      const result = await getGasEstimatesForClassicQuote(
        quote,
        fromAddress,
        chainId,
        [DEFAULT_GAS_STRATEGY]
      )
      expect(Array.isArray(result)).toBe(true)
      expect(result.length).toBeGreaterThanOrEqual(0)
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
        methodParameters: { calldata: '0x', value: '0' },
        gasUseEstimate: '250000',
        gasPrice: '30000000000',
      } as unknown as ClassicQuote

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
      const factorPct = Math.floor(DEFAULT_GAS_STRATEGY.limitInflationFactor * 100)
      const inflated = BigNumber.from(250000).mul(factorPct).div(100)
      expect(BigNumber.from((result[0] as { gasLimit: string }).gasLimit)).toEqual(inflated)
    })

    /**
     * 集成层回归：sender 为 UNCONNECTED_ADDRESS（未连接钱包 / quote-only 请求）时
     *   1) `generateGasEstimates` 事前短路，**绝不**调用 `provider.estimateGas`
     *      → 避免对本地 anvil / 公共 RPC 发出必然失败的 eth_estimateGas（Insufficient funds / UNPREDICTABLE_GAS_LIMIT）
     *   2) `getGasEstimatesForClassicQuote` 正常从 `quote.gasUseEstimate` 兜底构建出 1 条估算
     *      → 前端侧体验不受影响；后端侧不再有 RPC 噪声与无效 round-trip
     */
    it('should skip estimateGas and fall back to quote.gasUseEstimate when sender is UNCONNECTED_ADDRESS', async () => {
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
        methodParameters: { calldata: '0x', value: '0' },
        gasUseEstimate: '250000',
        gasPrice: '30000000000',
      } as unknown as ClassicQuote

      const result = await getGasEstimatesForClassicQuote(
        quote,
        UNCONNECTED_ADDRESS,
        chainId,
        [DEFAULT_GAS_STRATEGY]
      )

      // 关键断言：占位 sender 绝不触发 estimateGas
      expect(mockEstimateGas).not.toHaveBeenCalled()

      // 兜底路径仍然输出有效 gasEstimates
      expect(result).toHaveLength(1)
      expect(result[0]).toHaveProperty('gasFee')
      expect(result[0]).toHaveProperty('gasLimit')
      const factorPct = Math.floor(DEFAULT_GAS_STRATEGY.limitInflationFactor * 100)
      const inflated = BigNumber.from(250000).mul(factorPct).div(100)
      expect(BigNumber.from((result[0] as { gasLimit: string }).gasLimit)).toEqual(inflated)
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
        methodParameters: { calldata: '0x', value: '0' },
        gasUseEstimate: '250000',
        gasPrice: '30000000000',
      } as unknown as ClassicQuote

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
})
