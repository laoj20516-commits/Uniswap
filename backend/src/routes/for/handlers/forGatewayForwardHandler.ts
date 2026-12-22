import {
  getForOffRampWidgetUrlLocalStubResponse,
  getForTransferWidgetUrlLocalStubResponse,
  getForWidgetUrlLocalStubResponse,
} from '../constants/forLocalStubUrls.js'
import { isForGatewayAutoFallbackEnabled } from '../config/forGatewayConfig.js'
import { FOR_PROXY_ONLY_PATHS } from '../forPathName.js'
import { loadForServiceConfig } from '../config/forServiceConfig.js'
import {
  isForGatewayUpstreamAuthOrUnavailable,
  postToForGateway,
} from '../services/forGatewayClient.js'
import { getQuoteLocalStub, getTransferServiceProvidersLocalStub } from '../services/forService.js'
import type { ForResponseType } from '../../../utils/validateForApiResponse.js'
import { formatForErrorResponse } from '../../../utils/validateForApiResponse.js'
import { recordForApiMetric, outcomeFromStatusCode } from '../metrics/recordForApiMetric.js'
import type { ForHandler } from './types.js'
import { sendForJson } from './forResponse.js'

type GatewayFallbackEntry = {
  getData: () => object
  responseType: ForResponseType
}

const GATEWAY_AUTO_FALLBACK_BY_PATH: Partial<Record<string, GatewayFallbackEntry>> = {
  Quote: { getData: getQuoteLocalStub, responseType: 'Quote' },
  TransferServiceProviders: {
    getData: getTransferServiceProvidersLocalStub,
    responseType: 'TransferServiceProviders',
  },
  WidgetUrl: { getData: getForWidgetUrlLocalStubResponse, responseType: 'WidgetUrl' },
  TransferWidgetUrl: { getData: getForTransferWidgetUrlLocalStubResponse, responseType: 'WidgetUrl' },
  OffRampWidgetUrl: { getData: getForOffRampWidgetUrlLocalStubResponse, responseType: 'WidgetUrl' },
}

function shouldServeGatewayAutoFallback(pathName: string, status: number): boolean {
  if (!isForGatewayAutoFallbackEnabled()) {
    return false
  }
  if (!GATEWAY_AUTO_FALLBACK_BY_PATH[pathName]) {
    return false
  }
  return isForGatewayUpstreamAuthOrUnavailable(status) || status === 404
}

export const forGatewayForwardHandler: ForHandler = {
  name: 'ForGatewayForward',
  matches: (ctx) => {
    if (ctx.pathName === 'OffRampTransferDetails' || ctx.pathName === 'Transaction') {
      return false
    }
    const config = loadForServiceConfig()
    return FOR_PROXY_ONLY_PATHS.has(ctx.pathName) || !config.useLocal
  },
  handle: async (ctx) => {
    const start = Date.now()
    const pathName = ctx.pathName
    const body = ctx.req.body ?? {}

    try {
      const upstream = await postToForGateway(pathName, body, ctx.req)

      if (shouldServeGatewayAutoFallback(pathName, upstream.status)) {
        const entry = GATEWAY_AUTO_FALLBACK_BY_PATH[pathName]
        if (entry && sendForJson(ctx.res, pathName, entry.getData(), entry.responseType, 'GATEWAY_FALLBACK')) {
          return
        }
      }

      if (upstream.status >= 200 && upstream.status < 300) {
        const responseType = GATEWAY_AUTO_FALLBACK_BY_PATH[pathName]?.responseType
        if (responseType && typeof upstream.data === 'object' && upstream.data !== null) {
          sendForJson(ctx.res, pathName, upstream.data as object, responseType)
          return
        }
        recordForApiMetric({
          pathName,
          outcome: 'SUCCESS',
          statusCode: upstream.status,
          durationMs: Date.now() - start,
        })
        ctx.res.status(upstream.status).json(upstream.data)
        return
      }

      recordForApiMetric({
        pathName,
        outcome: outcomeFromStatusCode(upstream.status),
        statusCode: upstream.status,
        durationMs: Date.now() - start,
      })
      ctx.res.status(upstream.status).json(upstream.data)
    } catch (err) {
      recordForApiMetric({ pathName, outcome: 'FAILURE', statusCode: 500, durationMs: Date.now() - start })
      ctx.res.status(500).json(
        formatForErrorResponse('INTERNAL', err instanceof Error ? err.message : 'Internal server error')
      )
    }
  },
}
