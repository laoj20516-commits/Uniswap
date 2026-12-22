import type { PartialMessage } from '@bufbuild/protobuf'
import { ConnectError } from '@connectrpc/connect'
import { useMutation } from '@connectrpc/connect-query'
import { UseMutationResult } from '@tanstack/react-query'
import { createConnectTransportWithDefaults } from 'uniswap/src/data/rest/base'
import { proxy } from 'uniswap/src/data/rest/conversionTracking/api/api-ConversionProxyService_connectquery'
import { ProxyRequest, ProxyResponse } from 'uniswap/src/data/rest/conversionTracking/api/api_pb'
import { getConversionProxyApiBaseUrl } from 'uniswap/src/data/rest/conversionTracking/utils'
import { CONNECT_RPC_SEARCH_REQUEST_TIMEOUT_MS } from 'utilities/src/time/time'

const conversionProxyTransport = createConnectTransportWithDefaults({
  baseUrl: getConversionProxyApiBaseUrl(),
})

export function useConversionProxy(): UseMutationResult<
  ProxyResponse,
  ConnectError,
  PartialMessage<ProxyRequest>
> {
  return useMutation(proxy, {
    transport: conversionProxyTransport,
    callOptions: { timeoutMs: CONNECT_RPC_SEARCH_REQUEST_TIMEOUT_MS },
  })
}
