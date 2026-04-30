/** Thrown when an exact-output swap cannot deliver the full amount (mirrors Uniswap V3 pool revert semantics). */
export class InsufficientReservesError extends Error {
  public readonly isInsufficientReservesError: true = true

  public constructor(message = 'Insufficient liquidity for this trade.') {
    super(message)
    this.name = this.constructor.name
    if (Object.setPrototypeOf) {
      Object.setPrototypeOf(this, new.target.prototype)
    }
  }
}
