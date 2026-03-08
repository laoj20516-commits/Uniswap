/**
 * FOR (Fiat On-Ramp) Router
 *
 * 1. 本地实现（useLocal 时）：GetCountry, SupportedCountries, SupportedTokens, SupportedFiatCurrencies
 *    这些可提供默认静态数据，不依赖外部服务。
 * 2. OffRampTransferDetails：统一 sessionId 模式，先尝试 Gateway（Meld），失败则回退 MoonPay API
 * 3. 其余代理到外部：Quote, TransferServiceProviders, WidgetUrl, TransferWidgetUrl,
 *    Transaction, OffRampWidgetUrl
 *
 * 响应校验与 fallback：在返回客户端前用 validateForApiResponse 校验并补全 logos 等字段。
 * 错误格式：4xx/5xx 统一返回 { errorCode, message }。
 */

import type { Request, Response } from 'express'
import express from 'express'
import {
  getCountry,
  getSupportedCountries,
  getSupportedFiatCurrencies,
  getSupportedTokens,
} from './services/forService.js'
import { getOffRampTransferDetails } from './services/offRampTransferDetailsService.js'
import { loadForServiceConfig } from './config/forServiceConfig.js'
import { forProxy } from '../cloudflareGatewayProxy.js'
import {
  validateAndNormalizeForResponse,
  formatForErrorResponse,
  type ForResponseType,
} from '../../utils/validateForApiResponse.js'
import { parseRequest, REQUEST_VALIDATION_ERROR } from '../../utils/validateRequestBody.js'

const router = express.Router()

/** 仅本地实现：可提供有意义的默认数据 */
const LOCAL_PATHS: Record<string, (req: Request) => object> = {
  SupportedCountries: getSupportedCountries,
  GetCountry: (_req) => getCountry(),
  SupportedTokens: getSupportedTokens,
  SupportedFiatCurrencies: getSupportedFiatCurrencies,
}

/** 始终代理到外部，不实现本地 */
const PROXY_ONLY_PATHS = new Set([
  'Quote',
  'TransferServiceProviders',
  'WidgetUrl',
  'TransferWidgetUrl',
  'Transaction',
  'OffRampWidgetUrl',
])

router.all('/*', async (req: Request, res: Response, next: () => void) => {
  const pathName = req.path.replace(/^\//, '').split('/')[0] || req.path
  const config = loadForServiceConfig()

  // Transaction: require sessionId before proxying to Gateway
  if (pathName === 'Transaction') {
    const parsed = parseRequest<{ sessionId: string }>(req, { apiType: 'For' })
    if (!parsed.success) {
      return res.status(400).json(REQUEST_VALIDATION_ERROR.formatDetail(parsed.error))
    }
    // SessionId validated; continue to proxy
  }

  // OffRampTransferDetails: unified sessionId handler (Gateway + MoonPay fallback)
  if (pathName === 'OffRampTransferDetails') {
    const parsed = parseRequest<{ sessionId: string }>(req, { apiType: 'For' })
    if (!parsed.success) {
      return res.status(400).json(REQUEST_VALIDATION_ERROR.formatDetail(parsed.error))
    }
    const { sessionId } = parsed.data
    try {
      const rawData = await getOffRampTransferDetails(sessionId)
      if (!rawData) {
        return res.status(404).json(formatForErrorResponse('NOT_FOUND', 'OffRamp transfer details not found'))
      }
      const validated = validateAndNormalizeForResponse(rawData, 'OffRampTransferDetails')
      if (!validated.success) {
        return res.status(502).json(formatForErrorResponse('VALIDATION_FAILED', validated.error))
      }
      res.setHeader('Content-Type', 'application/json')
      return res.json(validated.data)
    } catch (err) {
      return res.status(500).json(
        formatForErrorResponse('INTERNAL', err instanceof Error ? err.message : 'Internal server error')
      )
    }
  }

  if (PROXY_ONLY_PATHS.has(pathName) || !config.useLocal) {
    return forProxy(req, res, next)
  }

  const handler = LOCAL_PATHS[pathName]
  if (!handler) {
    return forProxy(req, res, next)
  }

  const responseTypeMap: Record<string, ForResponseType> = {
    GetCountry: 'GetCountry',
    SupportedCountries: 'SupportedCountries',
    SupportedTokens: 'SupportedTokens',
    SupportedFiatCurrencies: 'SupportedFiatCurrencies',
  }

  try {
    const rawData = handler(req)
    const responseType = responseTypeMap[pathName]
    if (responseType) {
      const validated = validateAndNormalizeForResponse(rawData, responseType)
      if (!validated.success) {
        return res.status(502).json(formatForErrorResponse('VALIDATION_FAILED', validated.error))
      }
      res.setHeader('Content-Type', 'application/json')
      return res.json(validated.data)
    }
    res.setHeader('Content-Type', 'application/json')
    res.json(rawData)
  } catch (err) {
    res.status(500).json(
      formatForErrorResponse('INTERNAL', err instanceof Error ? err.message : 'Internal server error')
    )
  }
})

export default router
