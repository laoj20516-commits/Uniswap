import { parseRequest, REQUEST_VALIDATION_ERROR } from '../../../utils/validateRequestBody.js'
import { isForTransactionLocalStubEnabled } from '../config/forStubFlags.js'
import { isForGatewayAutoFallbackEnabled } from '../config/forGatewayConfig.js'
import {
  isForGatewayUpstreamAuthOrUnavailable,
  isForTransactionNotFoundStatus,
  postToForGateway,
} from '../services/forGatewayClient.js'
import { recordForApiMetric } from '../metrics/recordForApiMetric.js'
import type { ForHandler, ForHandlerContext } from './types.js'
import { sendForJson } from './forResponse.js'

/** Contract: polling returns 200 with an empty body when the session is not ready yet. */
function sendTransactionNotReady(res: import('express').Response): void {
  sendForJson(res, 'Transaction', {}, 'Transaction')
}

export const forTransactionHandler: ForHandler = {
  name: 'Transaction',
  matches: (ctx) => ctx.pathName === 'Transaction',
  handle: async (ctx) => {
    const parsed = parseRequest<{ sessionId: string; forceFetch?: boolean }>(ctx.req, { apiType: 'For' })
    if (!parsed.success) {
      recordForApiMetric({ pathName: 'Transaction', outcome: 'FAILURE', statusCode: 400 })
      ctx.res.status(400).json(REQUEST_VALIDATION_ERROR.formatDetail(parsed.error))
      return
    }

    if (isForTransactionLocalStubEnabled()) {
      sendForJson(ctx.res, 'Transaction', {}, 'Transaction', 'LOCAL_STUB')
      return
    }

    const start = Date.now()
    const upstream = await postToForGateway('Transaction', parsed.data, ctx.req)

    if (isForTransactionNotFoundStatus(upstream.status)) {
      sendTransactionNotReady(ctx.res)
      return
    }

    if (
      isForGatewayAutoFallbackEnabled() &&
      isForGatewayUpstreamAuthOrUnavailable(upstream.status)
    ) {
      sendForJson(ctx.res, 'Transaction', {}, 'Transaction', 'GATEWAY_FALLBACK')
      return
    }

    if (upstream.status >= 200 && upstream.status < 300) {
      const payload =
        typeof upstream.data === 'object' && upstream.data !== null ? (upstream.data as object) : {}
      if (!('transaction' in payload) || (payload as { transaction?: unknown }).transaction == null) {
        sendTransactionNotReady(ctx.res)
        return
      }
      sendForJson(ctx.res, 'Transaction', payload, 'Transaction')
      return
    }

    recordForApiMetric({
      pathName: 'Transaction',
      outcome: 'FAILURE',
      statusCode: upstream.status,
      durationMs: Date.now() - start,
    })
    ctx.res.status(upstream.status).json(upstream.data)
  },
}

/** Transaction is fully handled in {@link forTransactionHandler}; never stream-proxy. */
export function transactionReadyForProxy(_ctx: ForHandlerContext): boolean {
  return false
}
