import { describe, it, expect } from '@jest/globals'
import { areAddressesEqual } from '../test/helpers/addresses.js'
import { defaultAbiCoder } from '@ethersproject/abi'
import { encodeUniversalRouterFromClassicQuote } from './universalRouterEncodeService.js'
import type { ClassicQuoteData, V2PoolInRoute, V3PoolInRoute, V4PoolInRoute } from './quoteService.types.js'

const WETH = '0xC02aaA39b223FE8D0A0e5C4F27eAD9083C756Cc2'
const USDC = '0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48'
const APXUSD = '0x98a878b1cd98131b271883b390f68d2c90674665'
const NATIVE = '0x0000000000000000000000000000000000000000'

function minimalClassicQuote(
  overrides: Partial<ClassicQuoteData> & Pick<ClassicQuoteData, 'route'>,
): ClassicQuoteData {
  return {
    blockNumber: '20010000',
    amount: '1000000000000000000',
    amountDecimals: '18',
    quote: '3000000000',
    quoteDecimals: '6',
    quoteGasAdjusted: '3000000000',
    quoteGasAdjustedDecimals: '6',
    routeString: 'WETH -> USDC',
    chainId: 1,
    tradeType: 'EXACT_INPUT',
    ...overrides,
  }
}

function makeV2Hop(): V2PoolInRoute {
  const tokenIn = { address: WETH, chainId: 1, decimals: '18', symbol: 'WETH' }
  const tokenOut = { address: USDC, chainId: 1, decimals: '6', symbol: 'USDC' }
  return {
    type: 'v2-pool',
    address: '0x0000000000000000000000000000000000000001',
    tokenIn,
    tokenOut,
    reserve0: { token: tokenIn, quotient: '1000000000000000000' },
    reserve1: { token: tokenOut, quotient: '3000000000' },
    amountIn: '1000000000000000000',
    amountOut: '3000000000',
  }
}

function makeV3Hop(): V3PoolInRoute {
  return {
    type: 'v3-pool',
    address: '0x0000000000000000000000000000000000000001',
    tokenIn: { address: WETH, chainId: 1, decimals: '18', symbol: 'WETH' },
    tokenOut: { address: USDC, chainId: 1, decimals: '6', symbol: 'USDC' },
    sqrtRatioX96: '79228162514264337593543950336',
    liquidity: '1000000000000000000',
    tickCurrent: '0',
    fee: '3000',
    amountIn: '1000000000000000000',
    amountOut: '3000000000',
  }
}

describe('encodeUniversalRouterFromClassicQuote', () => {
  it('encodes V2 exact-in with 5-parameter swap input for mainnet UniversalRouterV2', async () => {
    const encoded = await encodeUniversalRouterFromClassicQuote(
      minimalClassicQuote({ route: [[makeV2Hop()]] }),
      {
        slippageTolerance: 0.5,
        universalRouterVersion: '2.0',
      },
    )

    expect(encoded).not.toBeNull()
    expect(encoded!.commands).toBe('0x08')
    expect(encoded!.inputs).toHaveLength(1)

    const decoded = defaultAbiCoder.decode(
      ['address', 'uint256', 'uint256', 'address[]', 'bool'],
      encoded!.inputs[0],
    )
    expect(decoded).toHaveLength(5)
    expect(areAddressesEqual(encoded!.routerAddress, '0x66a9893cc07d91d95644aedd05d03f95e1dba8af')).toBe(
      true,
    )
  })

  it('uses V3 swap command with 5-field input when route is v3-only', async () => {
    const encoded = await encodeUniversalRouterFromClassicQuote(
      minimalClassicQuote({ route: [[makeV3Hop()]] }),
      {
        slippageTolerance: 0.5,
        universalRouterVersion: '2.0',
      },
    )

    expect(encoded).not.toBeNull()
    expect(encoded!.commands).toBe('0x00')
    const decoded = defaultAbiCoder.decode(
      ['address', 'uint256', 'uint256', 'bytes', 'bool'],
      encoded!.inputs[0],
    )
    expect(decoded).toHaveLength(5)
  })

  it('encodes production V4_SWAP (0x10) for native ETH → ERC20 exact-in single', async () => {
    const eth = '0x0000000000000000000000000000000000000000'
    const usdt = '0xdAC17F958D2ee523a2206206994597C13D831ec7'
    const hop: V4PoolInRoute = {
      type: 'v4-pool',
      address: '0x00000000000000000000000000000000000000aa',
      tokenIn: { address: eth, chainId: 1, decimals: '18', symbol: 'ETH' },
      tokenOut: { address: usdt, chainId: 1, decimals: '6', symbol: 'USDT' },
      fee: '500',
      tickSpacing: '10',
      hooks: '0x0000000000000000000000000000000000000000',
      liquidity: '1000000000000000000',
      sqrtRatioX96: '79228162514264337593543950336',
      tickCurrent: '0',
      amountIn: '8000000000000000000',
      amountOut: '14000000000',
    }
    const encoded = await encodeUniversalRouterFromClassicQuote(
      minimalClassicQuote({
        amount: '8000000000000000000',
        quote: '14000000000',
        input: { token: eth, amount: '8000000000000000000' },
        output: { token: usdt, amount: '14000000000' },
        route: [[hop]],
        routeString: 'ETH -> USDT',
      }),
      { slippageTolerance: 0.5, universalRouterVersion: '2.0' },
    )

    expect(encoded).not.toBeNull()
    expect(encoded!.commands).toBe('0x10')
    expect(encoded!.inputs).toHaveLength(1)
    expect(areAddressesEqual(encoded!.routerAddress, '0x66a9893cc07d91d95644aedd05d03f95e1dba8af')).toBe(true)

    const [actions, params] = defaultAbiCoder.decode(['bytes', 'bytes[]'], encoded!.inputs[0])
    expect(actions).toMatch(/^0x060c0f$/i)
    expect(params).toHaveLength(3)
  })

  it('wraps native ETH then V4_SWAP when hop currency is WETH', async () => {
    const eth = '0x0000000000000000000000000000000000000000'
    const usdt = '0xdAC17F958D2ee523a2206206994597C13D831ec7'
    const hop: V4PoolInRoute = {
      type: 'v4-pool',
      address: '0x00000000000000000000000000000000000000aa',
      tokenIn: { address: WETH, chainId: 1, decimals: '18', symbol: 'WETH' },
      tokenOut: { address: usdt, chainId: 1, decimals: '6', symbol: 'USDT' },
      fee: '500',
      tickSpacing: '10',
      hooks: eth,
      liquidity: '1000000000000000000',
      sqrtRatioX96: '79228162514264337593543950336',
      tickCurrent: '0',
      amountIn: '8000000000000000000',
      amountOut: '14000000000',
    }
    const encoded = await encodeUniversalRouterFromClassicQuote(
      minimalClassicQuote({
        amount: '8000000000000000000',
        quote: '14000000000',
        input: { token: 'ETH', amount: '8000000000000000000' },
        output: { token: usdt, amount: '14000000000' },
        route: [[hop]],
        routeString: 'ETH -> USDT',
      }),
      { slippageTolerance: 0.5, universalRouterVersion: '2.0' },
    )

    expect(encoded).not.toBeNull()
    // WRAP_ETH (0x0b) + V4_SWAP (0x10)
    expect(encoded!.commands).toBe('0x0b10')
    expect(encoded!.inputs).toHaveLength(2)
    const [actions] = defaultAbiCoder.decode(['bytes', 'bytes[]'], encoded!.inputs[1])
    // SWAP_EXACT_IN_SINGLE + SETTLE(payerIsUser=false) + TAKE_ALL
    expect(actions).toMatch(/^0x060b0f$/i)
  })

  it('should encode EXACT_OUTPUT native ETH→USDC with WRAP and V3 amounts aligned to quote legs', async () => {
    const amountOut = '1000000' // 1 USDC
    const amountIn = '519530113460961' // quoted ETH wei
    const hop: V3PoolInRoute = {
      type: 'v3-pool',
      address: '0x88e6a0c2ddd26feeb64f039a2c41296fcb3f5640',
      tokenIn: { address: WETH, chainId: 1, decimals: '18', symbol: 'WETH' },
      tokenOut: { address: USDC, chainId: 1, decimals: '6', symbol: 'USDC' },
      sqrtRatioX96: '79228162514264337593543950336',
      liquidity: '1000000000000000000',
      tickCurrent: '0',
      fee: '500',
      amountIn,
      amountOut,
    }
    const encoded = await encodeUniversalRouterFromClassicQuote(
      minimalClassicQuote({
        tradeType: 'EXACT_OUTPUT',
        amount: amountOut,
        quote: amountIn,
        amountDecimals: '6',
        quoteDecimals: '18',
        input: { token: 'ETH', amount: amountIn },
        output: { token: USDC, amount: amountOut, recipient: '0x0000000000000000000000000000000000000002' },
        route: [[hop]],
        routeString: 'ETH -> USDC',
      }),
      { slippageTolerance: 0.5, universalRouterVersion: '2.0' },
    )

    expect(encoded).not.toBeNull()
    // WRAP_ETH (0x0b) + V3_SWAP_EXACT_OUT (0x01)
    expect(encoded!.commands).toBe('0x0b01')
    expect(encoded!.inputs).toHaveLength(2)

    const wrapDecoded = defaultAbiCoder.decode(['address', 'uint256'], encoded!.inputs[0])
    const maxInWithSlippage = BigInt(amountIn) * 10050n / 10000n
    expect(wrapDecoded[1].toString()).toBe(maxInWithSlippage.toString())
    // msg.value must fund WRAP_ETH (exact-out includes slippage headroom)
    expect(encoded!.value).toBe(maxInWithSlippage.toString())

    const swapDecoded = defaultAbiCoder.decode(
      ['address', 'uint256', 'uint256', 'bytes', 'bool'],
      encoded!.inputs[1],
    )
    expect(swapDecoded[1].toString()).toBe(amountOut)
    expect(swapDecoded[2].toString()).toBe(maxInWithSlippage.toString())
    // After WRAP to ADDRESS_THIS, payerIsUser must be false (SOURCE_ROUTER)
    expect(swapDecoded[4]).toBe(false)
  })

  it('should append PAY_PORTION + SWEEP when portionBips > 0 on ERC20 exact-out', async () => {
    const amountOut = '1000000'
    const amountIn = '519530113460961'
    const feeRecipient = '0x1111111111111111111111111111111111111111'
    const hop: V3PoolInRoute = {
      type: 'v3-pool',
      address: '0x88e6a0c2ddd26feeb64f039a2c41296fcb3f5640',
      tokenIn: { address: WETH, chainId: 1, decimals: '18', symbol: 'WETH' },
      tokenOut: { address: USDC, chainId: 1, decimals: '6', symbol: 'USDC' },
      sqrtRatioX96: '79228162514264337593543950336',
      liquidity: '1000000000000000000',
      tickCurrent: '0',
      fee: '500',
      amountIn,
      amountOut,
    }
    const encoded = await encodeUniversalRouterFromClassicQuote(
      minimalClassicQuote({
        tradeType: 'EXACT_OUTPUT',
        amount: amountOut,
        quote: amountIn,
        amountDecimals: '6',
        quoteDecimals: '18',
        input: { token: 'ETH', amount: amountIn },
        output: { token: USDC, amount: amountOut, recipient: '0x0000000000000000000000000000000000000002' },
        portionBips: 25,
        portionAmount: '2500',
        portionRecipient: feeRecipient,
        route: [[hop]],
        routeString: 'ETH -> USDC',
      }),
      { slippageTolerance: 0.5, universalRouterVersion: '2.0' },
    )

    expect(encoded).not.toBeNull()
    // WRAP + V3_EXACT_OUT + PAY_PORTION + SWEEP
    expect(encoded!.commands).toBe('0x0b010604')
    expect(encoded!.inputs).toHaveLength(4)
    const maxInWithSlippage = BigInt(amountIn) * 10050n / 10000n
    expect(encoded!.value).toBe(maxInWithSlippage.toString())
    const swapDecoded = defaultAbiCoder.decode(
      ['address', 'uint256', 'uint256', 'bytes', 'bool'],
      encoded!.inputs[1],
    )
    expect(swapDecoded[4]).toBe(false)
    // Exact-out + portion: swap amountOut elevated by portionAmount so user keeps requested out.
    expect(swapDecoded[1].toString()).toBe('1002500')
    const portionDecoded = defaultAbiCoder.decode(
      ['address', 'address', 'uint256'],
      encoded!.inputs[2],
    )
    expect(areAddressesEqual(portionDecoded[0], USDC)).toBe(true)
    expect(areAddressesEqual(portionDecoded[1], feeRecipient)).toBe(true)
    expect(portionDecoded[2].toString()).toBe('25')
  })

  it('should skip PAY_PORTION when output token has buyFeeBps (FOT cannot transfer to router)', async () => {
    const amountIn = '100000000000000000'
    const amountOut = '580178682424113681784'
    const feeRecipient = '0x1111111111111111111111111111111111111111'
    const neural = '0x32b053f2cba79f80ada5078cb6b305da92bde6e1'
    const hop: V2PoolInRoute = {
      type: 'v2-pool',
      tokenIn: { address: WETH, chainId: 1, decimals: '18', symbol: 'WETH' },
      tokenOut: {
        address: neural,
        chainId: 1,
        decimals: '18',
        symbol: 'NEURAL',
        buyFeeBps: '400',
        sellFeeBps: '400',
      },
      reserve0: {
        token: {
          address: neural,
          chainId: 1,
          decimals: '18',
          symbol: 'NEURAL',
          buyFeeBps: '400',
          sellFeeBps: '400',
        },
        quotient: '1',
      },
      reserve1: {
        token: { address: WETH, chainId: 1, decimals: '18', symbol: 'WETH' },
        quotient: '1',
      },
      amountIn,
      amountOut,
    }
    const encoded = await encodeUniversalRouterFromClassicQuote(
      minimalClassicQuote({
        tradeType: 'EXACT_INPUT',
        amount: amountIn,
        quote: amountOut,
        amountDecimals: '18',
        quoteDecimals: '18',
        input: { token: 'ETH', amount: amountIn },
        output: { token: neural, amount: amountOut },
        portionBips: 25,
        portionRecipient: feeRecipient,
        route: [[hop]],
        routeString: 'ETH --V2--> NEURAL',
      }),
      { slippageTolerance: 0.5, universalRouterVersion: '2.0' },
    )

    expect(encoded).not.toBeNull()
    // WRAP + V2_EXACT_IN only (no PAY_PORTION / SWEEP)
    expect(encoded!.commands).toBe('0x0b08')
    expect(encoded!.inputs).toHaveLength(2)
  })

  it('should encode mixed V3→V4 path (ETH→USDC→apxUSD) with WRAP_ETH, V3, and V4_SWAP', async () => {
    const ethIn = '7000000000000000000'
    const usdcMid = '21000000000'
    const apxOut = '580178682424113681784'
    const v3Hop: V3PoolInRoute = {
      type: 'v3-pool',
      address: '0x88e6a0c2ddd26feeb64f039a2c41296fcb3f5640',
      tokenIn: { address: NATIVE, chainId: 1, decimals: '18', symbol: 'ETH' },
      tokenOut: { address: USDC, chainId: 1, decimals: '6', symbol: 'USDC' },
      sqrtRatioX96: '79228162514264337593543950336',
      liquidity: '1000000000000000000',
      tickCurrent: '0',
      fee: '500',
      amountIn: ethIn,
      amountOut: usdcMid,
    }
    const v4Hop: V4PoolInRoute = {
      type: 'v4-pool',
      address: '0x2480aea56b9b5d691713fc84efe6443eadd888773490ef12aed44655d96a63b1',
      tokenIn: { address: USDC, chainId: 1, decimals: '6', symbol: 'USDC' },
      tokenOut: { address: APXUSD, chainId: 1, decimals: '18', symbol: 'apxUSD' },
      fee: '100',
      tickSpacing: '1',
      hooks: '0x0000000000000000000000000000000000000000',
      liquidity: '4284938528118969687',
      sqrtRatioX96: '79228162514264337593543950336',
      tickCurrent: '0',
      amountIn: usdcMid,
      amountOut: apxOut,
    }

    const encoded = await encodeUniversalRouterFromClassicQuote(
      minimalClassicQuote({
        amount: ethIn,
        quote: apxOut,
        amountDecimals: '18',
        quoteDecimals: '18',
        input: { token: 'ETH', amount: ethIn },
        output: { token: APXUSD, amount: apxOut },
        route: [[v3Hop, v4Hop]],
        routeString: 'ETH -> USDC -> apxUSD',
      }),
      { slippageTolerance: 0.5, universalRouterVersion: '2.0' },
    )

    expect(encoded).not.toBeNull()
    // WRAP_ETH (0x0b) + V3_SWAP_EXACT_IN (0x00) + V4_SWAP (0x10)
    expect(encoded!.commands).toBe('0x0b0010')
    expect(encoded!.inputs).toHaveLength(3)
    expect(encoded!.value).toBe(ethIn)
  })
})
