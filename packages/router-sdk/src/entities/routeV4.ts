import { Currency } from '@laotl5342/sdk-core'
import { Route as V4RouteSDK } from '@uniswap/v4-sdk'

import { Protocol } from './protocol.js'

// Split from `route.ts` so test bundles that only import RouteV3 / MixedRoute do not
// pull `@uniswap/v4-sdk` (esbuild "imported but never used" on route.test chunks).

/** V4 route wrapper (@uniswap/v4-sdk types use npm sdk-core; avoid `implements IRoute` to prevent dual-Price d.ts issues) */
export class RouteV4<TInput extends Currency, TOutput extends Currency> extends V4RouteSDK<
  TInput,
  TOutput
> {
  public readonly protocol: Protocol = Protocol.V4

  constructor(v4Route: V4RouteSDK<TInput, TOutput>) {
    super(v4Route.pools, v4Route.input, v4Route.output)
  }

  public get path(): ReadonlyArray<Currency> {
    return this.currencyPath
  }
}
