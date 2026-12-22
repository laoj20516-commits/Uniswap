// @ts-nocheck

jest.mock('../../../utils/logger.js', () => ({
  getLogger: () => ({
    info: jest.fn(),
    warn: jest.fn(),
    error: jest.fn(),
    debug: jest.fn(),
    http: jest.fn(),
  }),
}))

jest.mock('../config/approvalConfig.js', () => ({
  loadApprovalConfig: () => ({ allowanceCheckTimeout: 5000 }),
}))

jest.mock('../../../graphql/utils/validation.js', () => {
  const actual = jest.requireActual('../../../graphql/utils/validation.js')
  return {
    ...actual,
    AddressValidator: {
      ...actual.AddressValidator,
      normalizeToken: jest.fn((_chain: unknown, token: string) => token),
      normalizeNative: jest.fn((_chain: unknown, token: string) => token),
    },
  }
})

jest.mock('../../../graphql/utils/currencyResolver.js', () => ({
  currencyFromChainAndAddress: jest.fn(() => null),
  isNativeCurrency: jest.fn(() => false),
}))

jest.mock('../../../types/chainInfo.types.js', () => ({
  getChainFromChainId: jest.fn(() => 'ETHEREUM'),
}))

jest.mock('../../../utils/permit2address.js', () => ({
  ...jest.requireActual('../../../utils/permit2address.js'),
}))

jest.mock('./approvalService.js', () => ({
  checkApprovalService: jest.fn(),
}))

jest.mock('./approvalOnChainReads.js', () => ({
  readPermit2Allowance: jest.fn(),
}))

jest.mock('./swapService.js', () => ({
  createSwapService: jest.fn(),
}))

import { describe, expect, it, jest, beforeEach } from '@jest/globals'
import { checkApprovalService } from './approvalService.js'
import { PERMIT2_INTERFACE } from '../../../utils/permit2Interface.js'
import { getUniversalRouterAddress } from '@laotl5342/universal-router/constants'
import { PERMIT2_APPROVE_METHOD_HASH } from 'utilities/src/calldata/encodePermit2ApproveCalldata'
import { readPermit2Allowance } from './approvalOnChainReads.js'
import { createSwapService } from './swapService.js'
import { buildSwap5792Calls, transactionRequestTo5792Call } from './swap5792Service.js'
import { currencyFromChainAndAddress, isNativeCurrency } from '../../../graphql/utils/currencyResolver.js'

const mockCheckApprovalService = jest.mocked(checkApprovalService)
const mockReadPermit2Allowance = jest.mocked(readPermit2Allowance)
const mockCreateSwapService = jest.mocked(createSwapService)
const mockCurrencyFromChainAndAddress = jest.mocked(currencyFromChainAndAddress)
const mockIsNativeCurrency = jest.mocked(isNativeCurrency)

const WALLET = '0x23618e81E3f5cdF7f54C3d65f7FBc0aBf5B21E8f'
const USDC = '0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48'
const ROUTER = '0x000000000004444c5dc75cb358380b2f29415183'

const baseQuote = {
  routing: 'CLASSIC',
  swapper: WALLET,
  chainId: 1,
  input: { token: USDC, amount: '10000000', decimals: 6 },
  output: { token: '0x6B175474E89094C44Da98b954EedeAC495271d0F', amount: '1', decimals: 18 },
}

function approvalTx(data: string) {
  return {
    to: USDC,
    from: WALLET,
    data,
    value: '0',
    chainId: 1,
  }
}

function swapTx() {
  return {
    to: ROUTER,
    from: WALLET,
    data: '0xswapswap',
    value: '0',
    chainId: 1,
  }
}

describe('transactionRequestTo5792Call', () => {
  it('should map TransactionRequest fields to EIP-5792 call shape', () => {
    const call = transactionRequestTo5792Call({
      to: '0x1111111111111111111111111111111111111111',
      data: '0xdeadbeef',
      value: '0',
      chainId: 1,
      gasLimit: '21000',
    })

    expect(call).toEqual({
      to: '0x1111111111111111111111111111111111111111',
      data: '0xdeadbeef',
      value: '0',
      gasLimit: '21000',
    })
  })
})

describe('buildSwap5792Calls', () => {
  beforeEach(() => {
    jest.clearAllMocks()
    mockCurrencyFromChainAndAddress.mockReturnValue(null)
    mockIsNativeCurrency.mockReturnValue(false)
    mockCreateSwapService.mockResolvedValue({
      requestId: 'swap_req_1',
      swap: swapTx(),
    })
  })

  it('should assemble cancel + approve + swap for ERC20 input', async () => {
    mockCheckApprovalService.mockResolvedValue({
      requestId: 'approval_1',
      cancel: approvalTx('0xcancel'),
      approval: approvalTx('0xapprove'),
    })

    const result = await buildSwap5792Calls({ quote: baseQuote })

    expect(result.calls).toHaveLength(3)
    expect(result.calls[0].data).toBe('0xcancel')
    expect(result.calls[1].data).toBe('0xapprove')
    expect(result.calls[2].data).toBe('0xswapswap')
    expect(result.from).toBe(WALLET)
    expect(result.chainId).toBe(1)
  })

  it('should append Permit2 approve before swap when permitData is present and allowance is insufficient', async () => {
    mockCheckApprovalService.mockResolvedValue({
      requestId: 'approval_1',
      cancel: null,
      approval: null,
    })
    mockReadPermit2Allowance.mockResolvedValue({
      amount: { lt: () => true, gte: () => false },
      expiration: { gt: () => false },
    })

    const result = await buildSwap5792Calls({
      quote: baseQuote,
      permitData: { domain: {}, types: {}, values: {} },
    })

    expect(result.calls.length).toBeGreaterThanOrEqual(2)
    expect(result.calls[0].to?.toLowerCase()).toBe('0x000000000022d473030f116ddee9f6b43ac78ba3')
    expect(result.calls[0].data!.toLowerCase().startsWith(`0x${PERMIT2_APPROVE_METHOD_HASH}`)).toBe(true)
    const decoded = PERMIT2_INTERFACE.decodeFunctionData('approve', result.calls[0].data!)
    expect(decoded.spender.toLowerCase()).toBe(getUniversalRouterAddress(1, '2.0')!.toLowerCase())
    expect(result.calls[result.calls.length - 1].data).toBe('0xswapswap')
  })

  it('should skip Permit2 approve when allowance is already sufficient', async () => {
    mockCheckApprovalService.mockResolvedValue({
      requestId: 'approval_1',
      cancel: null,
      approval: null,
    })
    mockReadPermit2Allowance.mockResolvedValue({
      amount: { gte: () => true, lt: () => false },
      expiration: { gt: () => true },
    })

    const result = await buildSwap5792Calls({
      quote: baseQuote,
      permitData: { domain: {}, types: {}, values: {} },
    })

    expect(result.calls).toHaveLength(1)
    expect(result.calls[0].data).toBe('0xswapswap')
  })

  it('should return only swap call for native ETH input', async () => {
    mockIsNativeCurrency.mockReturnValue(true)
    mockCurrencyFromChainAndAddress.mockReturnValue({ isNative: true })

    const result = await buildSwap5792Calls({
      quote: {
        ...baseQuote,
        input: { token: '0xEeeeeEeeeEeEeeEeEeEeeEEEeeeeEeeeeeeeEEeE', amount: '1000000000000000000', decimals: 18 },
      },
    })

    expect(mockCheckApprovalService).not.toHaveBeenCalled()
    expect(result.calls).toHaveLength(1)
    expect(result.calls[0].data).toBe('0xswapswap')
  })

  it('should throw when quote is missing required classic fields', async () => {
    await expect(buildSwap5792Calls({ quote: { routing: 'CLASSIC' } })).rejects.toThrow(
      'swap_5792 requires ClassicQuote with swapper, input token, amount, and chainId',
    )
  })
})
