/**
 * Classic Routing API 形态：GET /api/quote?tokenInAddress=…&type=exactIn&protocols=v2,v3,…
 *
 * - apps/web 使用 POST + Unified JSON（同路径 /api/quote），见 index.ts。
 * - packages/routing-api E2E（quote.full.ts）仍用 GET + query，与历史 Lambda 一致。
 * - 此处不走外网 axios 转发（interface.gateway 等对服务端 GET 常 403）；询价栈与 POST 一致（见 unifiedClassicQuote）。
 */
import type { Request, Response } from 'express'
import { formatUnits } from 'ethers'

/** Routing API（Lambda）里 *Decimals 字段实为 `CurrencyAmount.toExact()`，与代币「位数」字符串不同。 */
function safeFormatExactFromQuotient(quotient: string | undefined, decimalsCount: number): string {
  if (quotient == null || quotient === '') {
    return '0'
  }
  const d =
    Number.isFinite(decimalsCount) && decimalsCount >= 0 && decimalsCount <= 255 ? Math.floor(decimalsCount) : 18
  try {
    return formatUnits(quotient, d)
  } catch {
    return '0'
  }
}

function parseDecimalsCountField(raw: string | undefined, fallback: number): number {
  if (raw == null || raw === '') {
    return fallback
  }
  const n = parseInt(String(raw), 10)
  if (!Number.isFinite(n) || n < 0 || n > 255) {
    return fallback
  }
  return n
}
import { sanitizeRouteTokenDecimals } from '../services/quoteService.js'
import { generateUnifiedClassicQuote } from '../services/unifiedClassicQuote.js'
import {
  validateRoutingApiClassicGetQuoteAsync,
  validateRoutingApiClassicGetQuoteSync,
} from './routingApiClassicQuoteValidation.js'
import { ensureClassicQuoteMethodParametersTo } from '../services/swapRouterEncodeService.js'
import { convertNativeAddressesInRoute } from '../utils/convertNativeAddressInRoute.js'
import { DEFAULT_CLASSIC_PROTOCOL_TOKENS } from '../services/classicRoutingProtocols.js'
import type { ClassicQuoteData, QuoteRequest, URAQuoteResponse } from '../services/quoteService.types.js'
import { getLogger } from '../utils/logger.js'

export function parseClassicProtocolsParam(raw: unknown): string[] {
  const s =
    typeof raw === 'string' ? raw : Array.isArray(raw) ? (raw as string[]).filter(Boolean).join(',') : ''
  if (!String(s).trim()) {
    return [...DEFAULT_CLASSIC_PROTOCOL_TOKENS]
  }
  const out: string[] = []
  for (const p of String(s).split(',')) {
    const u = p.trim().toUpperCase()
    if (u === 'V2') {out.push('V2')}
    else if (u === 'V3') {out.push('V3')}
    else if (u === 'V4') {out.push('V4')}
    else if (u === 'MIXED') {out.push('MIXED')}
  }
  return out.length > 0 ? out : [...DEFAULT_CLASSIC_PROTOCOL_TOKENS]
}

/** routing-api E2E：Lambda 对纯 v4 路径返回 false（与 Dynamo 缓存策略一致）；否则 true。 */
function routeUsesOnlyV4Pools(route: ClassicQuoteData['route']): boolean {
  if (!Array.isArray(route) || route.length === 0) {
    return false
  }
  let sawHop = false
  for (const leg of route) {
    if (!Array.isArray(leg)) {
      continue
    }
    for (const hop of leg) {
      if (hop == null || typeof hop !== 'object') {
        continue
      }
      sawHop = true
      if ((hop as { type?: string }).type !== 'v4-pool') {
        return false
      }
    }
  }
  return sawHop
}

function resolveHitsCachedRoutesForClassic(
  query: Request['query'],
  classic: ClassicQuoteData,
): boolean {
  if (classic.hitsCachedRoutes === true || classic.hitsCachedRoutes === false) {
    return classic.hitsCachedRoutes
  }
  // 与 packages/routing-api E2E（quote.full.ts）一致：仅指定单一协议（v2 / v3 / v4 / mixed）时不走 classic route cache 命中语义。
  const protocols = parseClassicProtocolsParam(query.protocols)
  if (protocols.length === 1) {
    return false
  }
  return !routeUsesOnlyV4Pools(classic.route)
}

/** E2E：无 slippage+deadline 时为「仅询价」响应，不返回 methodParameters（见 packages/routing-api/test/mocha/e2e/quote.full.ts）。 */
function shouldIncludeMethodParametersInClassicResponse(query: Request['query']): boolean {
  const slippage = String(query.slippageTolerance ?? '').trim()
  const deadline = String(query.deadline ?? '').trim()
  return slippage !== '' && deadline !== ''
}

function isClassicUraResponse(ura: URAQuoteResponse): ura is URAQuoteResponse & { quote: ClassicQuoteData } {
  if (ura.routing !== 'CLASSIC' || ura.quote == null || typeof ura.quote !== 'object') {
    return false
  }
  const q = ura.quote as ClassicQuoteData
  return Array.isArray(q.route) && typeof q.blockNumber === 'string'
}

/**
 * 与 routing-api Lambda 中 `estimatedGasUsedGasToken` 语义接近：优先用 classic 已填字段，否则用 gas 单位 × gasPriceWei 得 native wei，再格式化为小数。
 * native 小数位默认 18（EVM 主网及多数 L2）；与 `formatUnits` 一致。
 */
function gasUseEstimateGasTokenFields(classic: ClassicQuoteData): {
  gasUseEstimateGasToken?: string
  gasUseEstimateGasTokenDecimals?: string
} {
  if (
    classic.gasUseEstimateGasToken != null &&
    classic.gasUseEstimateGasToken !== '' &&
    classic.gasUseEstimateGasTokenDecimals != null &&
    classic.gasUseEstimateGasTokenDecimals !== ''
  ) {
    const d = parseDecimalsCountField(classic.gasUseEstimateGasTokenDecimals, 18)
    return {
      gasUseEstimateGasToken: classic.gasUseEstimateGasToken,
      gasUseEstimateGasTokenDecimals: safeFormatExactFromQuotient(classic.gasUseEstimateGasToken, d),
    }
  }
  const units = classic.gasUseEstimate
  const gp = classic.gasPriceWei
  if (units == null || gp == null || units === '' || gp === '') {
    return {}
  }
  try {
    const wei = BigInt(units) * BigInt(gp)
    if (wei <= 0n) {
      return {}
    }
    const nativeDecimals = 18
    return {
      gasUseEstimateGasToken: wei.toString(),
      gasUseEstimateGasTokenDecimals: formatUnits(wei, nativeDecimals),
    }
  } catch {
    return {}
  }
}

export function classicToRoutingApiQuoteJson(classic: ClassicQuoteData): Record<string, unknown> {
  // 与 quoteService.generateQuote 一致；若报价来自其他入口或旧数据，此处补全 `to`，避免与 swapRouterEncodeService 分叉两套启发式。
  ensureClassicQuoteMethodParametersTo(classic)

  const dAmount = parseDecimalsCountField(classic.amountDecimals, 18)
  const dQuote = parseDecimalsCountField(classic.quoteDecimals, 18)
  const dGasQuote = parseDecimalsCountField(classic.gasUseEstimateQuoteDecimals, dQuote)

  const mpIn = classic.methodParameters
  let methodParameters: { calldata: string; value: string; to: string } | undefined
  if (mpIn && typeof mpIn.calldata === 'string' && typeof mpIn.value === 'string') {
    const to =
      typeof mpIn.to === 'string' && mpIn.to.trim() !== '' ? mpIn.to.trim() : ''
    // 与 routing-api 契约一致：只要返回 methodParameters，就必须带正确 `to`；仍缺则整段省略，避免错误链上调用。
    if (to) {
      methodParameters = { calldata: mpIn.calldata, value: mpIn.value, to }
    }
  }

  const gasTokenFields = gasUseEstimateGasTokenFields(classic)

  const priceImpact =
    classic.priceImpact != null && Number.isFinite(classic.priceImpact) ? String(classic.priceImpact) : undefined

  const quoteId = classic.quoteId ?? classic.requestId ?? 'local'
  return {
    quoteId,
    amount: classic.amount,
    amountDecimals: safeFormatExactFromQuotient(classic.amount, dAmount),
    quote: classic.quote,
    quoteDecimals: safeFormatExactFromQuotient(classic.quote, dQuote),
    quoteGasAdjusted: classic.quoteGasAdjusted,
    quoteGasAdjustedDecimals: safeFormatExactFromQuotient(classic.quoteGasAdjusted, dQuote),
    quoteGasAndPortionAdjusted: classic.quoteGasAndPortionAdjusted,
    quoteGasAndPortionAdjustedDecimals:
      classic.quoteGasAndPortionAdjusted != null && classic.quoteGasAndPortionAdjusted !== ''
        ? safeFormatExactFromQuotient(classic.quoteGasAndPortionAdjusted, dQuote)
        : undefined,
    gasUseEstimate: classic.gasUseEstimate ?? '0',
    gasUseEstimateQuote: classic.gasUseEstimateQuote ?? '0',
    gasUseEstimateQuoteDecimals: safeFormatExactFromQuotient(classic.gasUseEstimateQuote ?? '0', dGasQuote),
    gasUseEstimateUSD: classic.gasUseEstimateUSD ?? '0',
    ...(gasTokenFields.gasUseEstimateGasToken != null
      ? {
          gasUseEstimateGasToken: gasTokenFields.gasUseEstimateGasToken,
          gasUseEstimateGasTokenDecimals: gasTokenFields.gasUseEstimateGasTokenDecimals,
        }
      : {}),
    simulationStatus: 'UNATTEMPTED',
    simulationError: false,
    gasPriceWei: classic.gasPriceWei ?? '0',
    blockNumber: classic.blockNumber,
    route: classic.route,
    routeString: classic.routeString,
    ...(methodParameters ? { methodParameters } : {}),
    ...(classic.portionBips != null ? { portionBips: classic.portionBips } : {}),
    ...(classic.portionRecipient ? { portionRecipient: classic.portionRecipient } : {}),
    ...(classic.portionAmount ? { portionAmount: classic.portionAmount } : {}),
    ...(classic.portionAmount != null &&
    classic.portionAmount !== '' &&
    classic.portionAmountDecimals != null &&
    classic.portionAmountDecimals !== ''
      ? {
          portionAmountDecimals: safeFormatExactFromQuotient(
            classic.portionAmount,
            parseDecimalsCountField(classic.portionAmountDecimals, dQuote),
          ),
        }
      : {}),
    ...(priceImpact != null ? { priceImpact } : {}),
  }
}

function scalarQueryParam(q: Request['query'], key: string): string {
  const v = q[key]
  if (v === undefined || v === null) {
    return ''
  }
  if (Array.isArray(v)) {
    const first = v[0]
    return first === undefined || first === null ? '' : String(first).trim()
  }
  return String(v).trim()
}

/**
 * 供 Express 注册的 GET /api/quote（classic query → routing-api 形状 JSON）。
 */
export async function handleRoutingApiClassicGetQuote(req: Request, res: Response): Promise<void> {
  try {
    const q = req.query

    const syncErr = validateRoutingApiClassicGetQuoteSync(q)
    if (syncErr) {
      res.status(syncErr.status).json(syncErr.body)
      return
    }

    const tokenIn = String(q.tokenInAddress ?? '').trim()
    const tokenOut = String(q.tokenOutAddress ?? '').trim()
    const tokenInChainId = Number(Array.isArray(q.tokenInChainId) ? q.tokenInChainId[0] : q.tokenInChainId)
    const tokenOutChainId = Number(Array.isArray(q.tokenOutChainId) ? q.tokenOutChainId[0] : q.tokenOutChainId)
    const amount = String(q.amount ?? '').trim()
    const typeRaw = String(Array.isArray(q.type) ? q.type[0] : q.type ?? '')
      .trim()
      .toLowerCase()
    const type = typeRaw === 'exactout' ? 'EXACT_OUTPUT' : 'EXACT_INPUT'

    const tokenErr = await validateRoutingApiClassicGetQuoteAsync(tokenIn, tokenOut, tokenInChainId)
    if (tokenErr) {
      res.status(tokenErr.status).json(tokenErr.body)
      return
    }

    const protocols = parseClassicProtocolsParam(q.protocols)
    const rawVersion = req.get('x-universal-router-version')?.trim()
    const universalRouterVersion: '1.2' | '2.0' = rawVersion === '1.2' ? '1.2' : '2.0'
    const gasPriceWeiQ = scalarQueryParam(q, 'gasPriceWei')
    const debugRoutingConfig = scalarQueryParam(q, 'debugRoutingConfig')
    const unicornSecret = scalarQueryParam(q, 'unicornSecret')
    const slippageTol = scalarQueryParam(q, 'slippageTolerance')
    const deadlineQ = scalarQueryParam(q, 'deadline')
    const recipientQ = scalarQueryParam(q, 'recipient')

    const requestPayload: QuoteRequest = {
      tokenIn,
      tokenInChainId,
      tokenOut,
      tokenOutChainId,
      amount,
      type,
      intent: 'quote',
      configs: [{ routingType: 'CLASSIC', protocols }],
      ...(gasPriceWeiQ !== '' ? { gasPriceWei: gasPriceWeiQ } : {}),
      ...(debugRoutingConfig !== '' ? { debugRoutingConfig } : {}),
      ...(unicornSecret !== '' ? { unicornSecret } : {}),
      ...(slippageTol !== '' ? { classicSlippageTolerance: slippageTol } : {}),
      ...(deadlineQ !== '' ? { classicDeadline: deadlineQ } : {}),
      ...(recipientQ !== '' ? { classicRecipient: recipientQ } : {}),
    }

    getLogger().debug('GET /api/quote (classic)', {
      tokenInChainId,
      tokenOutChainId,
      type,
      protocols,
      universalRouterVersion,
    })

    const ura = await generateUnifiedClassicQuote(requestPayload, { universalRouterVersion })
    if (!isClassicUraResponse(ura)) {
      res.status(502).json({
        errorCode: 'NO_CLASSIC_QUOTE',
        detail: `Expected CLASSIC routing quote, got routing=${ura.routing}`,
      })
      return
    }

    // 与 POST /api/quote（index apiQuote）一致：池子内原生统一为 wrapped，满足 routing-api E2E / 前端 Route 构造。
    const classicQuote = ura.quote
    const quoteForJson: ClassicQuoteData =
      Array.isArray(classicQuote.route) && classicQuote.route.length > 0
        ? {
            ...classicQuote,
            route: sanitizeRouteTokenDecimals(
              convertNativeAddressesInRoute(classicQuote.route, tokenInChainId) as ClassicQuoteData['route'],
            ),
          }
        : classicQuote

    const body = classicToRoutingApiQuoteJson(quoteForJson) as Record<string, unknown>
    if (!shouldIncludeMethodParametersInClassicResponse(q)) {
      delete body.methodParameters
    }
    body.hitsCachedRoutes = resolveHitsCachedRoutesForClassic(q, quoteForJson)
    res.status(200).json(body)
  } catch (e: unknown) {
    const msg = e instanceof Error ? e.message : String(e)
    getLogger().error('GET /api/quote (classic) failed', { error: msg })
    res.status(500).json({ errorCode: 'INTERNAL', detail: msg })
  }
}
