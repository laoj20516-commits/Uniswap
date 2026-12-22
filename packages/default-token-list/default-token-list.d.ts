/**
 * Typings for the default token list JSON (main: build/uniswap-default.tokenlist.json).
 * Keeps TS happy before/without a local build output; runtime still loads the JSON via package "main".
 */
declare const tokenList: {
  readonly name: string
  readonly timestamp: string
  readonly version: { readonly major: number; readonly minor: number; readonly patch: number }
  readonly tokens: ReadonlyArray<{
    readonly chainId: number
    readonly address: string
    readonly name: string
    readonly symbol: string
    readonly decimals: number
    readonly logoURI?: string
  }>
}
export default tokenList
