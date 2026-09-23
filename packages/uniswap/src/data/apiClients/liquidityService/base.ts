import { Interceptor } from '@connectrpc/connect'
import { config } from 'uniswap/src/config'
import { createConnectTransportWithDefaults } from 'uniswap/src/data/rest/base'

function tradingApiKeyInterceptor(): Interceptor {
  return (next) => (request) => {
    if (config.tradingApiKey) {
      request.header.set('x-api-key', config.tradingApiKey)
    }
    return next(request)
  }
}

/**
 * Connect transport for `@uniswap/client-liquidity` (HookList, etc.).
 * Uses the same local `/v2` base as other ConnectRPC clients so unhandled
 * methods can be proxied by the backend gateway.
 */
export const liquidityServiceTransport = createConnectTransportWithDefaults({
  useHttpGet: true,
  interceptors: [tradingApiKeyInterceptor()],
})
