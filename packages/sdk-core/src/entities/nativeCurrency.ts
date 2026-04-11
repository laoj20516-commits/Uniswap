import { BaseCurrency } from './baseCurrency'
import { ICurrency, IToken } from './types'

/**
 * Represents the native currency of the chain on which it resides, e.g.
 */
export abstract class NativeCurrency extends BaseCurrency {
  public readonly isNative: true = true
  public readonly isToken: false = false

  /**
   * Returns whether this currency is functionally equivalent to the other currency
   * @param other the other currency
   */
  public abstract equals(other: ICurrency): boolean

  /**
   * Return the wrapped version of this currency that can be used with the Uniswap contracts
   */
  public abstract get wrapped(): IToken
}
