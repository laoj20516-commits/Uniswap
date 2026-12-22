declare const describe: (name: string, fn: () => void) => void
declare const it: (name: string, fn: () => void) => void
declare const expect: (value: unknown) => {
  toBe: (expected: unknown) => void
  toEqual: (expected: unknown) => void
}

import {
  NATIVE_ADDRESS_FOR_TRADING_API,
  getWrappedNativeTokenInfoForRoute,
} from '../constants/chainAddresses.js'
import { convertNativeAddressesInRoute } from './convertNativeAddressInRoute.js'

type TokenLike = {
  address: string
  chainId: number
  symbol: string
  decimals: string
}

type V2LikePool = {
  tokenIn: TokenLike
  tokenOut: TokenLike
  reserve0: { token: TokenLike; quotient: string }
  reserve1: { token: TokenLike; quotient: string }
}

const CHAIN_ID_MAINNET = 1
const WETH = getWrappedNativeTokenInfoForRoute(CHAIN_ID_MAINNET)

const USDC: TokenLike = {
  address: '0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48',
  chainId: CHAIN_ID_MAINNET,
  symbol: 'USDC',
  decimals: '6',
}

const DAI: TokenLike = {
  address: '0x6b175474e89094c44da98b954eedeac495271d0f',
  chainId: CHAIN_ID_MAINNET,
  symbol: 'DAI',
  decimals: '18',
}

function makeNativeToken(): TokenLike {
  return {
    address: NATIVE_ADDRESS_FOR_TRADING_API,
    chainId: CHAIN_ID_MAINNET,
    symbol: 'ETH',
    decimals: '18',
  }
}

describe('convertNativeAddressesInRoute', () => {
  it('converts native tokens to wrapped in tokenIn/tokenOut/reserve tokens', () => {
    const native = makeNativeToken()
    const route: V2LikePool[][] = [
      [
        {
          tokenIn: { ...native },
          tokenOut: { ...USDC },
          reserve0: { token: { ...native }, quotient: '100' },
          reserve1: { token: { ...USDC }, quotient: '200' },
        },
      ],
    ]

    const out = convertNativeAddressesInRoute(route, CHAIN_ID_MAINNET)
    const pool = out[0][0]

    expect(pool.tokenIn.address.toLowerCase()).toBe(WETH.address.toLowerCase())
    expect(pool.tokenIn.symbol).toBe(WETH.symbol)
    expect(pool.tokenIn.decimals).toBe(String(WETH.decimals))
    expect(pool.reserve0.token.address.toLowerCase()).toBe(WETH.address.toLowerCase())
    expect(pool.tokenOut.address).toBe(USDC.address)
    expect(pool.reserve1.token.address).toBe(USDC.address)
  })

  it('keeps wrapped tokens unchanged', () => {
    const route: V2LikePool[][] = [
      [
        {
          tokenIn: { address: WETH.address, chainId: CHAIN_ID_MAINNET, symbol: WETH.symbol, decimals: String(WETH.decimals) },
          tokenOut: { ...USDC },
          reserve0: {
            token: { address: WETH.address, chainId: CHAIN_ID_MAINNET, symbol: WETH.symbol, decimals: String(WETH.decimals) },
            quotient: '100',
          },
          reserve1: { token: { ...USDC }, quotient: '200' },
        },
      ],
    ]

    const out = convertNativeAddressesInRoute(route, CHAIN_ID_MAINNET)
    expect(out).toEqual(route)
  })

  it('keeps normal ERC20 tokens unchanged', () => {
    const route: V2LikePool[][] = [
      [
        {
          tokenIn: { ...USDC },
          tokenOut: { ...DAI },
          reserve0: { token: { ...USDC }, quotient: '100' },
          reserve1: { token: { ...DAI }, quotient: '200' },
        },
      ],
    ]

    const out = convertNativeAddressesInRoute(route, CHAIN_ID_MAINNET)
    expect(out).toEqual(route)
  })

  it('returns original route when chainId is invalid', () => {
    const route: V2LikePool[][] = [
      [
        {
          tokenIn: makeNativeToken(),
          tokenOut: { ...USDC },
          reserve0: { token: makeNativeToken(), quotient: '100' },
          reserve1: { token: { ...USDC }, quotient: '200' },
        },
      ],
    ]

    const out = convertNativeAddressesInRoute(route, -1)
    expect(out).toBe(route)
  })
})
