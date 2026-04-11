// entities/route.ts

import { Route as V2RouteSDK } from '@laotl5342/v2-sdk'
import { Route as V3RouteSDK } from '@laotl5342/v3-sdk'
import { Protocol } from './protocol.js'
import { Currency, Price } from '@laotl5342/sdk-core'
import { MixedRoutePool, MixedRouteSDK } from './mixedRoute/route.js'

export interface IRoute<TInput extends Currency, TOutput extends Currency> {
  protocol: Protocol
  /** Mutable Pool[] on V3 routes; Pair[] on V2 (via pairs); union on mixed. */
  pools: MixedRoutePool[]
  /** Hop currencies; V2/V3 routes use wrapped tokens along the path. */
  path: ReadonlyArray<Currency>
  midPrice: Price<TInput, TOutput>
  input: TInput
  output: TOutput
}

// V2 route wrapper
export class RouteV2<TInput extends Currency, TOutput extends Currency>
  extends V2RouteSDK<TInput, TOutput>
  implements IRoute<TInput, TOutput>
{
  public readonly protocol: Protocol = Protocol.V2

  public get pools(): MixedRoutePool[] {
    return this.pairs as MixedRoutePool[]
  }

  constructor(v2Route: V2RouteSDK<TInput, TOutput>) {
    super(v2Route.pairs, v2Route.input, v2Route.output)
  }
}

// V3 route wrapper
export class RouteV3<TInput extends Currency, TOutput extends Currency>
  extends V3RouteSDK<TInput, TOutput>
  implements IRoute<TInput, TOutput>
{
  public readonly protocol: Protocol = Protocol.V3

  constructor(v3Route: V3RouteSDK<TInput, TOutput>) {
    super(v3Route.pools, v3Route.input, v3Route.output)
  }

  public get path(): ReadonlyArray<Currency> {
    return this.tokenPath
  }
}

// Mixed route wrapper
export class MixedRoute<TInput extends Currency, TOutput extends Currency>
  extends MixedRouteSDK<TInput, TOutput>
  implements IRoute<TInput, TOutput>
{
  public readonly protocol: Protocol = Protocol.MIXED

  constructor(mixedRoute: MixedRouteSDK<TInput, TOutput>) {
    super(mixedRoute.pools, mixedRoute.input, mixedRoute.output)
  }
}
