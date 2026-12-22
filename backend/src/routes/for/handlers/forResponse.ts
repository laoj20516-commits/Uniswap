import type { Response } from 'express'
import {
  validateAndNormalizeForResponse,
  formatForErrorResponse,
  type ForResponseType,
} from '../../../utils/validateForApiResponse.js'
import { recordForApiMetric } from '../metrics/recordForApiMetric.js'

export function sendForJson(
  res: Response,
  pathName: string,
  rawData: object,
  responseType: ForResponseType,
  outcome: 'SUCCESS' | 'LOCAL_STUB' | 'GATEWAY_FALLBACK' = 'SUCCESS'
): boolean {
  const validated = validateAndNormalizeForResponse(rawData, responseType)
  if (!validated.success) {
    recordForApiMetric({ pathName, outcome: 'VALIDATION_FAILED', statusCode: 502 })
    res.status(502).json(formatForErrorResponse('VALIDATION_FAILED', validated.error))
    return false
  }
  recordForApiMetric({ pathName, outcome, statusCode: 200 })
  res.setHeader('Content-Type', 'application/json')
  res.json(validated.data)
  return true
}
