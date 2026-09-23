import { createPromiseClient, type PromiseClient } from '@connectrpc/connect'
import { LiquidityService } from '@uniswap/client-liquidity/dist/uniswap/liquidity/v2/api_connect'
import type { HookListRequest, HookListResponse } from '@uniswap/client-liquidity/dist/uniswap/liquidity/v2/api_pb'
import { liquidityServiceTransport } from 'uniswap/src/data/apiClients/liquidityService/base'

export type V2LiquidityServiceRpcClient = PromiseClient<typeof LiquidityService>

export type V2LiquidityServiceClient = {
  hookList: (params: HookListRequest) => Promise<HookListResponse>
}

export function createV2LiquidityServiceClient({
  rpcClient = createPromiseClient(LiquidityService, liquidityServiceTransport),
}: {
  rpcClient?: V2LiquidityServiceRpcClient
} = {}): V2LiquidityServiceClient {
  return {
    hookList: (params) => rpcClient.hookList(params),
  }
}
