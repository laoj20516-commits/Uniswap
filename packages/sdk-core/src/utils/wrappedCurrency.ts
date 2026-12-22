import { invariant } from './invariant'
import { Currency, Token, WETH9 } from '../entities'

/**
 * Returns the wrapped version of a currency that can be used with the Uniswap contracts
 * @param currency The currency to wrap
 * @param chainId The chain ID for which to get the wrapped currency
 * @returns The wrapped currency (WETH9 for native, or the token itself)
 */
export function wrappedCurrency(currency: Currency, chainId: number): Token {
  if (currency.isToken) return currency
  invariant(currency.chainId === chainId, 'CHAIN_ID')
  const weth9 = WETH9[chainId]
  invariant(!!weth9, `NO_WETH9:${chainId}`)
  return weth9
} 