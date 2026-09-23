import { loadForServiceConfig } from '../config/forServiceConfig.js'
import { FOR_PROXY_ONLY_PATHS } from '../forPathName.js'
import {
  getCountry,
  getSupportedCountries,
  getSupportedFiatCurrencies,
  getSupportedTokens,
} from '../services/forService.js'
import type { ForResponseType } from '../../../utils/validateForApiResponse.js'
import { formatForErrorResponse } from '../../../utils/validateForApiResponse.js'
import { recordForApiMetric } from '../metrics/recordForApiMetric.js'
import type { ForHandler, ForHandlerContext } from './types.js'
import { sendForJson } from './forResponse.js'

const LOCAL_HANDLERS: Record<string, (ctx: ForHandlerContext) => object> = {
  SupportedCountries: (ctx) => getSupportedCountries(ctx.req),
  GetCountry: () => getCountry(),
  SupportedTokens: (ctx) => getSupportedTokens(ctx.req),
  SupportedFiatCurrencies: (ctx) => getSupportedFiatCurrencies(ctx.req),
}

const RESPONSE_TYPE_MAP: Record<string, ForResponseType> = {
  GetCountry: 'GetCountry',
  SupportedCountries: 'SupportedCountries',
  SupportedTokens: 'SupportedTokens',
  SupportedFiatCurrencies: 'SupportedFiatCurrencies',
}

export const forLocalMetadataHandler: ForHandler = {
  name: 'LocalMetadata',
  matches: (ctx) => {
    const config = loadForServiceConfig()
    if (FOR_PROXY_ONLY_PATHS.has(ctx.pathName) || !config.useLocal) {
      return false
    }
    return ctx.pathName in LOCAL_HANDLERS
  },
  handle: (ctx) => {
    const handler = LOCAL_HANDLERS[ctx.pathName]
    if (!handler) {
      return
    }
    try {
      const rawData = handler(ctx)
      const responseType = RESPONSE_TYPE_MAP[ctx.pathName]
      if (responseType) {
        sendForJson(ctx.res, ctx.pathName, rawData, responseType)
        return
      }
      recordForApiMetric({ pathName: ctx.pathName, outcome: 'SUCCESS', statusCode: 200 })
      ctx.res.setHeader('Content-Type', 'application/json')
      ctx.res.json(rawData)
    } catch (err) {
      recordForApiMetric({ pathName: ctx.pathName, outcome: 'FAILURE', statusCode: 500 })
      ctx.res.status(500).json(
        formatForErrorResponse('INTERNAL', err instanceof Error ? err.message : 'Internal server error')
      )
    }
  },
}
