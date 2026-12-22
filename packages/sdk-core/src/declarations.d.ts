/**
 * toformat adds a toFormat instance method to decimal.js or big.js at runtime.
 * Returns the same constructor; instances gain toFormat() which big.js types don't declare.
 * @see https://github.com/MikeMcl/toFormat
 */
declare module 'toformat' {
  /**
   * Adds toFormat method to the constructor's prototype.
   * Accepts big.js or decimal.js constructor, returns the same with toFormat capability.
   * Return type is any to allow .toFormat() on instances (added at runtime, not in big.js types).
   */
  function toFormat(ctor: unknown): any

  export default toFormat
}
