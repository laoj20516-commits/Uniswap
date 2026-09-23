/**
 * FOR (Fiat On-Ramp) Router
 *
 * 1. 本地实现（useLocal 时）：GetCountry, SupportedCountries, SupportedTokens, SupportedFiatCurrencies
 *    这些可提供默认静态数据，不依赖外部服务。
 * 2. OffRampTransferDetails：统一 sessionId 模式，先尝试 Gateway（Meld），失败则回退 MoonPay API
 * 2b. TransferServiceProviders：可选本地桩（FOR_TRANSFER_SERVICE_PROVIDERS_LOCAL_STUB），避免网关不可达时 500
 * 3. 其余代理到外部：Quote, TransferServiceProviders（未开桩时）, WidgetUrl, TransferWidgetUrl,
 *    Transaction, OffRampWidgetUrl
 *
 * 响应校验与 fallback：在返回客户端前用 validateForApiResponse 校验并补全 logos 等字段。
 * 错误格式：4xx/5xx 统一返回 { errorCode, message }。
 */

import type { Request, Response } from 'express'
import express from 'express'
import { forProxy } from '../cloudflareGatewayProxy.js'
import { formatForErrorResponse } from '../../utils/validateForApiResponse.js'
import { defaultForHandlersFactory } from './handlers/forHandlersFactory.js'
import { resolveForPathName } from './forPathName.js'

const router = express.Router()

router.all('/*', async (req: Request, res: Response, next: () => void) => {
  const pathName = resolveForPathName(req.path)
  const ctx = { req, res, next, pathName }
  const handler = defaultForHandlersFactory.findHandler(ctx)
  if (handler) {
    try {
      await handler.handle(ctx)
    } catch (err) {
      if (!res.headersSent) {
        res.status(500).json(
          formatForErrorResponse('INTERNAL', err instanceof Error ? err.message : 'Internal server error')
        )
      }
    }
    return
  }
  forProxy(req, res, next)
})

export default router
