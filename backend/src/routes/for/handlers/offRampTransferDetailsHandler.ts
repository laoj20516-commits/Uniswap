import { parseRequest, REQUEST_VALIDATION_ERROR } from '../../../utils/validateRequestBody.js'
import { getOffRampTransferDetails } from '../services/offRampTransferDetailsService.js'
import { formatForErrorResponse } from '../../../utils/validateForApiResponse.js'
import { recordForApiMetric } from '../metrics/recordForApiMetric.js'
import type { ForHandler } from './types.js'
import { sendForJson } from './forResponse.js'

export const forOffRampTransferDetailsHandler: ForHandler = {
  name: 'OffRampTransferDetails',
  matches: (ctx) => ctx.pathName === 'OffRampTransferDetails',
  handle: async (ctx) => {
    const parsed = parseRequest<{ sessionId: string }>(ctx.req, { apiType: 'For' })
    if (!parsed.success) {
      recordForApiMetric({ pathName: 'OffRampTransferDetails', outcome: 'FAILURE', statusCode: 400 })
      ctx.res.status(400).json(REQUEST_VALIDATION_ERROR.formatDetail(parsed.error))
      return
    }
    const { sessionId } = parsed.data
    try {
      const rawData = await getOffRampTransferDetails(sessionId)
      if (!rawData) {
        recordForApiMetric({ pathName: 'OffRampTransferDetails', outcome: 'FAILURE', statusCode: 404 })
        ctx.res.status(404).json(formatForErrorResponse('NOT_FOUND', 'OffRamp transfer details not found'))
        return
      }
      sendForJson(ctx.res, 'OffRampTransferDetails', rawData, 'OffRampTransferDetails')
    } catch (err) {
      recordForApiMetric({ pathName: 'OffRampTransferDetails', outcome: 'FAILURE', statusCode: 500 })
      ctx.res.status(500).json(
        formatForErrorResponse('INTERNAL', err instanceof Error ? err.message : 'Internal server error')
      )
    }
  },
}
