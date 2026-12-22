/**
 * Base types for currency entities to avoid circular dependencies.
 * Kept minimal (type-only imports) so entities can import without pulling extra runtime deps.
 */

import type { BigNumber } from '@ethersproject/bignumber'

/**
 * Base interface for all currency types
 */
export interface ICurrency {
  readonly isNative: boolean
  readonly isToken: boolean
  readonly chainId: number
  readonly decimals: number
  readonly symbol?: string
  readonly name?: string
  equals(other: ICurrency): boolean
}

/**
 * Base interface for token types (ERC20).
 * Fee fields are used for fee-on-transfer (FOT) tokens, in basis points.
 */
export interface IToken extends ICurrency {
  readonly isNative: false
  readonly isToken: true
  readonly address: string
  /** Buy fee tax for FOT tokens, in basis points. Optional. */
  readonly buyFeeBps?: BigNumber
  /** Sell fee tax for FOT tokens, in basis points. Optional. */
  readonly sellFeeBps?: BigNumber
  sortsBefore(other: IToken): boolean
  get wrapped(): IToken
}

/**
 * Base interface for native currency types
 */
export interface INativeCurrency extends ICurrency {
  readonly isNative: true
  readonly isToken: false
  get wrapped(): IToken
}

/**
 * Union type for all currency types
 */
export type Currency = INativeCurrency | IToken

/**
 * Type guard to check if a currency is a token
 */
export function isToken(currency: ICurrency): currency is IToken {
  return currency.isToken
}

/**
 * Type guard to check if a currency is native
 */
export function isNativeCurrency(currency: ICurrency): currency is INativeCurrency {
  return currency.isNative
} 