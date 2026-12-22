/**
 * swapContractEncoding — unified local-package encode/decode surface for Trading API.
 */
import { describe, expect, it } from '@jest/globals'
import { defaultAbiCoder } from '@ethersproject/abi'
import { Token, CurrencyAmount, Percent, TradeType } from '@laotl5342/sdk-core'
import { Pool, Route, Trade as V3Trade } from '@laotl5342/v3-sdk'
import { SwapRouter } from '@laotl5342/router-sdk'
import {
  decodeSwapCalldataRevert,
  parseSwapRouter02Calldata,
  resolveSwapRouter02Address,
  UNIVERSAL_ROUTER_INTERFACE,
} from './swapContractEncoding.js'

describe('swapContractEncoding SwapRouter02', () => {
  it('resolveSwapRouter02Address should return mainnet deployment for chain 1', () => {
    expect(resolveSwapRouter02Address(1)).toMatch(/^0x[a-fA-F0-9]{40}$/)
  })

  it('parseSwapRouter02Calldata should round-trip router-sdk SwapRouter.swapCallParameters', () => {
    const USDC = {
      chainId: 1,
      address: '0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48',
      decimals: 6,
      symbol: 'USDC',
      name: 'USDC',
    }
    const WETH = {
      chainId: 1,
      address: '0xC02aaA39b223FE8D0A0e5C4F27eAD9083C756Cc2',
      decimals: 18,
      symbol: 'WETH',
      name: 'WETH',
    }
    const tokenIn = new Token(USDC.chainId, USDC.address, USDC.decimals, USDC.symbol, USDC.name)
    const tokenOut = new Token(WETH.chainId, WETH.address, WETH.decimals, WETH.symbol, WETH.name)
    const pool = new Pool(
      tokenIn,
      tokenOut,
      3000,
      '79228162514264337593543950336',
      '1000000000000000000',
      0,
    )
    const route = new Route([pool], tokenIn, tokenOut)
    const trade = V3Trade.createUncheckedTrade({
      route,
      inputAmount: CurrencyAmount.fromRawAmount(tokenIn, '1000000'),
      outputAmount: CurrencyAmount.fromRawAmount(tokenOut, '100000000000000000'),
      tradeType: TradeType.EXACT_INPUT,
    })
    const params = SwapRouter.swapCallParameters(trade, {
      slippageTolerance: new Percent(50, 10000),
      recipient: '0x0000000000000000000000000000000000000001',
      deadlineOrPreviousBlockhash: 2000000000,
    })
    const parsed = parseSwapRouter02Calldata(params.calldata)
    expect(parsed).not.toBeNull()
    expect(parsed?.functionName.startsWith('multicall')).toBe(true)
    expect(parsed?.innerCalls?.length).toBeGreaterThan(0)
    expect(parsed?.innerCalls?.[0]?.functionName).toMatch(/exactInput|swapExact/)
  })

  it('decodeSwapCalldataRevert should decode Universal Router ExecutionFailed', () => {
    const encoded = UNIVERSAL_ROUTER_INTERFACE.encodeErrorResult('ExecutionFailed', [0, '0x'])
    const decoded = decodeSwapCalldataRevert(encoded)
    expect(decoded?.errorName).toBe('ExecutionFailed')
    expect(decoded?.kind).toBe('universal-router-custom-error')
  })

  it('decodeSwapCalldataRevert should decode Error(string) for SwapRouter02 require paths', () => {
    const encoded = '0x08c379a0' + defaultAbiCoder.encode(['string'], ['STF']).slice(2)
    const decoded = decodeSwapCalldataRevert(encoded)
    expect(decoded?.errorName).toBe('Error(string)')
    expect(decoded?.decodedArgs?.[0]).toBe('STF')
  })
})
