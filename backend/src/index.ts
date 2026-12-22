// 1. 环境变量：必须先加载根 .env.defaults 并应用 LOCAL_DATA_TIER（见 config/loadEnvWithTier.ts）
import './config/loadEnvWithTier.js'

import path from 'path'
import { getRepoRootDir } from './utils/runtimePaths.js'

const repoRootDir = getRepoRootDir()

import compression from 'compression'
import cors from 'cors'
import {
  getAppsWebPublicDir,
  getBackendWebDir,
  getTradingApiSchemaFallbackPath,
  getTradingApiSchemaPath,
} from './utils/runtimePaths.js'
import { createWebMirrorStaticMiddleware } from './utils/webMirrorStatic.js'

// =============================================================================
// 2. 依赖与工具
// =============================================================================
import express from 'express'
import fs from 'fs'
import helmet from 'helmet'
import { createServer } from 'http'
import morgan from 'morgan'
import { config } from './config/env.js'

import type { NextFunction, Request, Response } from 'express'
import type { GraphQLSchema } from 'graphql'
import { UraQuoteE2eIssueCode } from 'utilities/src/e2e/backendHttpForensics.js'
import { ALL_CHAIN_IDS, getNativeAddress } from './constants/chainAddresses.js'
import {
  emitBackendHttpE2eTrace,
  resolveBackendE2eCorrelationId,
  resolveBackendE2eRequestId,
} from './e2e/backendProcessE2eTrace.js'
import { getBackendGraphQLHttpPath } from './graphql/graphqlHttpPath.js'
import { bootstrapLocalDataSourceApi } from './graphql/services/localDataService.js'
import { currencyFromChainAndAddress, isNativeCurrency } from './graphql/utils/currencyResolver.js'
import { AddressValidator } from './graphql/utils/validation.js'
import { jsonBodyParseErrorHandler } from './middleware/jsonBodyParseErrorHandler.js'
import { registerDataApiSubmitReportRoute } from './routes/connectrpc/dataApiSubmitReportRoute.js'
import { registerConnectRpcEndpoints } from './routes/connectrpc/index.js'
import { handleRoutingApiClassicGetQuote } from './routes/routingApiClassicGetQuote.js'
import { normalizeChainIdFromRequest } from './routes/rpcProxy.js'
import tradingApiRouter from './routes/tradingApi/index.js'
import {
  generateUnifiedRoutingQuote,
  generateUnifiedRoutingQuoteAfterOfficialFallback,
  generateUnifiedRoutingQuoteWithProvider,
} from './services/generateUnifiedRoutingQuote.js'
import { shouldFallbackFromOfficialQuoteProxy } from './services/officialQuoteParity.js'
import { proxyOfficialUnifiedRoutingQuote } from './services/quoteOfficialProxy.js'
import { sanitizeRouteTokenDecimals } from './services/quoteService.js'
import type {
  ClassicQuoteData,
  QuoteRequest,
  URAQuoteResponse,
  UnifiedQuoteIntent,
} from './services/quoteService.types.js'
import {
  formatInterval,
  formatTimestamp,
  getCurrentTimestamp,
} from './services/time-helpers/index.js'
import { getUnifiedRoutingQuoteProvider } from './services/unifiedRoutingQuoteMode.js'
import { getBackendChainInfoFromChainId } from './types/chainInfo.types.js'
import { parseSafe } from './types/scalars.js'
import { convertNativeAddressesInRoute } from './utils/convertNativeAddressInRoute.js'
import { copyAssetsIfMissing } from './utils/copyAssets.js'
import {
  getLanHttpBackendBases,
  getTrustedChromeExtensionCorsOrigins,
  isChromeExtensionOrigin,
  isLikelyPrivateLanHttpOrigin,
  parseExtraCorsOrigins,
} from './utils/devNetworkAccess.js'
import { setupGracefulShutdown } from './utils/graceful.js'
import { closeHttpServerGracefully, listenHttpServer } from './utils/httpServerListen.js'
import { formatIdForDevLog, getLogger, requestLogger, startupLogger } from './utils/logger.js'
import { initializeRpcConfig } from './utils/rpc.js'

// =============================================================================
// 3. 路径与配置辅助
// =============================================================================
// 在本地/开发环境下，我们不强制加载自定义 CSP 配置文件，避免缺失 csp.json 时产生噪声日志。
// 如果你以后需要严格的 CSP，可以在此重新接入读取 backend/public/csp.json 的逻辑。

if (process.env.NODE_ENV === 'production') {
  // eslint-disable-next-line no-console
  console.log(
    `[PROD] Server starting | env=production port=${process.env.BACKEND_PORT || 4000} version=${
      process.env.npm_package_version || '1.0.0'
    } timestamp=${formatTimestamp(getCurrentTimestamp())} timestampFormatted=${formatInterval(
      getCurrentTimestamp(),
    )}`,
  )
}

function appendApiQuoteStageLog(
  stage: 'provider' | 'post-process' | 'catch',
  message: string,
  stack?: string,
): void {
  if (process.env.NODE_ENV !== 'development') {
    return
  }
  try {
    const logsDir = path.join(repoRootDir, 'backend', 'logs')
    fs.mkdirSync(logsDir, { recursive: true })
    const logPath = path.join(logsDir, 'api-quote-stage.log')
    const lines = [
      `[${new Date().toISOString()}] [${stage}] ${message}`,
      ...(stack ? [stack] : []),
      '',
    ]
    fs.appendFileSync(logPath, lines.join('\n'), 'utf8')
  } catch {
    // ignore file-write errors in debug instrumentation
  }
}

function emitUraQuotePostE2eTrace(
  req: Request,
  input: {
    status: number
    code: UraQuoteE2eIssueCode
    durationMs: number
    message?: string
    requestId?: string
  },
): void {
  try {
    const headers = req.headers as Record<string, string | string[] | undefined>
    const correlationId = resolveBackendE2eCorrelationId(headers)
    emitBackendHttpE2eTrace({
      method: 'POST',
      url: '/api/quote',
      status: input.status,
      durationMs: input.durationMs,
      code: input.code,
      message: input.message,
      requestId: resolveBackendE2eRequestId(headers, input.requestId ?? `ura_quote_${Date.now()}`),
      ...(correlationId ? { correlationId } : {}),
      severity: input.code === UraQuoteE2eIssueCode.Failed ? 'error' : 'warn',
      spanName: 'URA quote',
      spanOp: 'ura.quote',
    })
  } catch {
    // Best-effort E2E diary only.
  }
}

const API_QUOTE_CACHE_TTL_MS = Number(process.env.API_QUOTE_CACHE_TTL_MS ?? '2000')
const API_QUOTE_CACHE_MAX_ENTRIES = 500
const apiQuoteResponseCache = new Map<string, { expiresAt: number; response: URAQuoteResponse }>()
const apiQuoteInFlight = new Map<string, Promise<URAQuoteResponse>>()

function buildApiQuoteCacheKey(
  provider: string,
  payload: QuoteRequest,
  universalRouterVersion: '1.2' | '2.0' | '2.2.0',
): string {
  const normalizeAddress = (value: unknown): string =>
    typeof value === 'string'
      ? value.trim().toLowerCase()
      : String(value ?? '')
          .trim()
          .toLowerCase()
  const normalizePrimitive = (value: unknown): string =>
    typeof value === 'string' ? value.trim() : String(value ?? '')

  const canonicalize = (value: unknown): unknown => {
    if (Array.isArray(value)) {
      return value.map(canonicalize)
    }
    if (value && typeof value === 'object') {
      const obj = value as Record<string, unknown>
      const keys = Object.keys(obj).sort()
      const out: Record<string, unknown> = {}
      for (const key of keys) {
        out[key] = canonicalize(obj[key])
      }
      return out
    }
    return value
  }

  const configSignatures = (payload.configs ?? [])
    .map((cfg) => JSON.stringify(canonicalize(cfg)))
    .sort()
    .join('|')

  const keyParts = [
    `provider=${provider}`,
    `ur=${universalRouterVersion}`,
    `in=${normalizeAddress(payload.tokenIn)}`,
    `inChain=${normalizePrimitive(payload.tokenInChainId)}`,
    `out=${normalizeAddress(payload.tokenOut)}`,
    `outChain=${normalizePrimitive(payload.tokenOutChainId)}`,
    `amount=${normalizePrimitive(payload.amount)}`,
    `type=${normalizePrimitive(payload.type)}`,
    `intent=${normalizePrimitive(payload.intent ?? 'quote')}`,
    `isUSDQuote=${payload.isUSDQuote === true ? '1' : '0'}`,
    `configs=${configSignatures}`,
  ]
  return keyParts.join(';')
}

function evictApiQuoteCacheIfNeeded(): void {
  if (apiQuoteResponseCache.size <= API_QUOTE_CACHE_MAX_ENTRIES) {
    return
  }
  const first = apiQuoteResponseCache.keys().next()
  if (!first.done) {
    apiQuoteResponseCache.delete(first.value)
  }
}

function isValidOpenApiSchema(filePath: string): boolean {
  if (!fs.existsSync(filePath)) {
    return false
  }
  try {
    const raw = fs.readFileSync(filePath, 'utf-8').trim()
    if (!raw) {
      return false
    }
    const obj = JSON.parse(raw)
    return Boolean(obj && (obj.openapi || obj.swagger))
  } catch {
    return false
  }
}

function registerTradingApiSchemaRoute(app: express.Express): void {
  const tradingApiSchemaPath = getTradingApiSchemaPath()
  const tradingApiSchemaFallbackPath = getTradingApiSchemaFallbackPath()
  app.get('/v2/trade/api.json', (_req: Request, res: Response) => {
    const pathToSend = isValidOpenApiSchema(tradingApiSchemaPath)
      ? tradingApiSchemaPath
      : isValidOpenApiSchema(tradingApiSchemaFallbackPath)
      ? tradingApiSchemaFallbackPath
      : null
    if (!pathToSend) {
      res.status(404).json({
        error: 'Trading API schema not found',
        path: tradingApiSchemaPath,
        fallbackPath: tradingApiSchemaFallbackPath,
      })
      return
    }
    res.type('application/json')
    res.sendFile(pathToSend)
  })
}

/** Build Express app for integration tests without binding a port. */
export async function createBackendApplicationForTests(): Promise<{ app: express.Express }> {
  const app = express()
  app.use(express.json())
  const statsigRouter = (await import('./routes/statsig.js')).default
  app.use('/v1/statsig-proxy', statsigRouter)

  // Production mount order: gas-fee on /api before generic gateway (parity with index.ts main()).
  const gasFeeRouter = (await import('./routes/gasFee.js')).default
  app.use('/api', gasFeeRouter)
  app.use('/', gasFeeRouter)

  const tradingApiRouter = (await import('./routes/tradingApi/index.js')).default
  app.use('/api/trading', tradingApiRouter)

  const uniswapxGatewayOrders = (await import('./routes/uniswapxGatewayOrders.js')).default
  app.use('/api', uniswapxGatewayOrders)

  const uniswapxGatewaySubmit = (await import('./routes/uniswapxGatewaySubmit.js')).default
  app.use('/api', uniswapxGatewaySubmit)

  const graphqlHttpPath = getBackendGraphQLHttpPath()
  const { getApolloMiddleware } = await import('./graphql/server.js')
  const apolloMiddleware = await getApolloMiddleware()
  app.use(graphqlHttpPath, apolloMiddleware)

  app.get(['/health', '/healthz'], (_req, res) => {
    res.json({ ok: true })
  })
  app.get('/health/explore', (_req, res) => {
    void (async () => {
      const { isPlaywrightExploreWarmupReady } = await import(
        './utils/playwrightExploreWarmupGate.js'
      )
      if (!isPlaywrightExploreWarmupReady()) {
        res.status(503).json({ ok: false, status: 'explore_warmup_pending' })
        return
      }
      res.json({ ok: true })
    })()
  })
  app.get('/health/startup', (_req, res) => {
    void (async () => {
      const { getPlaywrightExploreWarmupStatus } = await import(
        './utils/playwrightExploreWarmupGate.js'
      )
      res.json({
        ok: true,
        playwrightE2e: process.env.PLAYWRIGHT_E2E === '1' || process.env.IS_E2E_TEST === 'true',
        explore: getPlaywrightExploreWarmupStatus(),
      })
    })()
  })
  registerTradingApiSchemaRoute(app)
  return { app }
}

// =============================================================================
// 4. 主流程
// =============================================================================
async function main() {
  // ---------------------------------------------------------------------------
  // 4.1 启动：DB、资源复制、数据预加载、配置日志
  // ---------------------------------------------------------------------------
  const { ensureAppDataSource } = await import('./ormconfig.js')
  await ensureAppDataSource()

  copyAssetsIfMissing()

  const { stats: unifiedStats } = bootstrapLocalDataSourceApi()
  if (
    unifiedStats.fileExists &&
    (unifiedStats.tokensCount > 0 ||
      unifiedStats.poolsCount > 0 ||
      unifiedStats.localTokensCount > 0)
  ) {
    getLogger().info('Unified data source preloaded at startup', {
      resolvedPath: unifiedStats.resolvedPath,
      tokensCount: unifiedStats.tokensCount,
      poolsCount: unifiedStats.poolsCount,
      localTokensCount: unifiedStats.localTokensCount,
    })
  } else {
    getLogger().warn(
      'Unified data source missing or empty at startup (first requests may show no route until fallback)',
      {
        resolvedPath: unifiedStats.resolvedPath,
        fileExists: unifiedStats.fileExists,
        tokensCount: unifiedStats.tokensCount,
        poolsCount: unifiedStats.poolsCount,
        localTokensCount: unifiedStats.localTokensCount,
      },
    )
  }

  if (process.env.USE_LOCAL_ONLY === 'true') {
    getLogger().info(
      'USE_LOCAL_ONLY=true: quote pools + poolService/ListPools/GetPair/ListPositions default to local unified data (no subgraph-first / no subgraph fallback unless env overrides). RPC only where token metadata requires it.',
      { USE_LOCAL_ONLY: 'true' },
    )
  }

  if (process.env.QUOTE_INTERFACE_ALIGNMENT_CHECK === 'true') {
    getLogger().info(
      'QUOTE_INTERFACE_ALIGNMENT_CHECK=true: POST /api/trading/v1/quote will warn when classic route tokenIn/tokenOut differ from request (frontend validateTrade parity); responses are not auto-modified.',
    )
  }

  startupLogger()

  const port = Number(process.env.BACKEND_PORT) || 4000
  const host = process.env.HOST ?? '0.0.0.0'

  if (process.env.PLAYWRIGHT_E2E === '1' || process.env.IS_E2E_TEST === 'true') {
    try {
      const { setBackendE2eProcessIdentity } = await import('./e2e/backendProcessE2eTrace.js')
      setBackendE2eProcessIdentity({ role: 'full-backend', listenPort: port })
      const { recordE2eBackendTrace } = await import('utilities/src/e2e/recordBackendIssue.js')
      const { registerE2eBackendDiaryWriter } = await import(
        'utilities/src/e2e/recordPagesFunctionsE2eTrace.js'
      )
      registerE2eBackendDiaryWriter(recordE2eBackendTrace)
      getLogger().info(
        'Playwright E2E backend diary writer registered (functions meta/OG + processRole=full-backend)',
      )
    } catch (e) {
      getLogger().warn('Playwright E2E diary writer registration failed (non-critical)', {
        error: e instanceof Error ? e.message : String(e),
      })
    }
  }

  try {
    const { startPlaywrightEarlyHealthProbe } = await import(
      './utils/playwrightEarlyHealthProbe.js'
    )
    await startPlaywrightEarlyHealthProbe(port, host)
  } catch (e) {
    getLogger().warn('Playwright early health probe not started (non-critical)', {
      error: e instanceof Error ? e.message : String(e),
    })
  }

  // RPC 配置状态日志（QuickNode/fallback、各链 RPC 是否可用）；不阻塞启动，getRpcUrl/getRpcProviderByChainId 仍按需解析
  try {
    initializeRpcConfig()
  } catch (error) {
    getLogger().warn('RPC config initialization failed (non-critical)', {
      error: error instanceof Error ? error.message : String(error),
    })
  }

  try {
    const { bootstrapLocalRpcChainIfEnabled } = await import('./utils/bootstrapLocalRpcChain.js')
    await bootstrapLocalRpcChainIfEnabled()
  } catch (e) {
    // AUTO_START_LOCAL_RPC_CHAIN requires Anvil /ready + rpc-stub /readyz — do not swallow as soft-warn.
    getLogger().error(
      'Local Anvil / rpc-stub bootstrap failed — refusing incomplete local RPC chain (no public-RPC fallback)',
      {
        error: e instanceof Error ? e.message : String(e),
      },
    )
    throw e
  }

  try {
    const { installHttpOutboundProfiling } = await import('./utils/httpOutboundProfile.js')
    installHttpOutboundProfiling()
  } catch (e) {
    getLogger().warn('HTTP outbound profiling not installed', {
      error: e instanceof Error ? e.message : String(e),
    })
  }

  // ---------------------------------------------------------------------------
  // 4.2 应用创建与中间件（顺序：liveness → 日志 → 安全 → 解析 → CORS）
  // ---------------------------------------------------------------------------
  const app = express()
  // Register before requestLogger / heavy middleware so wedged GraphQL/RPC cannot starve liveness.
  app.get(['/health', '/healthz'], (_req, res) => {
    res.json({ ok: true })
  })
  app.use(requestLogger)
  app.use(
    helmet({
      crossOriginOpenerPolicy: false, // 关闭 COOP，兼容 Coinbase Wallet SDK
    }),
  )
  // Production-parity gzip (ENABLE_COMPRESSION; skips responses that already set Content-Encoding).
  if (config.compression.enabled) {
    app.use(
      compression({
        level: config.compression.level,
        threshold: 1024,
      }),
    )
  }
  if (process.env.NODE_ENV !== 'production') {
    // Morgan measures time-to-headers only — label explicitly so it is not compared to
    // Winston `responseFinishDurationMs` (middleware start → res.finish).
    app.use(
      morgan((tokens, req, res) => {
        const rid =
          (req as { requestId?: string }).requestId ||
          (typeof req.headers['x-request-id'] === 'string' ? req.headers['x-request-id'] : '')
        const headersMs = tokens['response-time'](req, res) || '0'
        return [
          tokens.method(req, res),
          tokens.url(req, res),
          tokens.status(req, res),
          `${headersMs} ms headers`,
          rid ? `RID:${formatIdForDevLog(rid)}` : 'RID:-',
        ].join(' ')
      }),
    )
  }
  app.use(express.json())

  // CORS: web, Metro / LAN dev servers (192.168.* 等), mobile schemes（MOB-3883）
  // Wallet/RN 从 http://<LAN-IP>:8081 等访问本机 backend:4000 时须放行 Origin，否则浏览器式预检会失败
  const allowedOrigins = [
    process.env.DOMAIN || 'http://localhost:3000',
    'http://localhost:3000',
    'http://localhost:8000',
    'http://127.0.0.1:3000',
    'http://127.0.0.1:8000',
    'https://app.uniswap.org',
    'https://uniswap.org',
    'https://api.uniswap.org',
    // Mobile app schemes
    'capacitor://localhost',
    'ionic://localhost',
    'https://localhost',
    'http://localhost',
    // Extension ↔ local EW stub (Challenge / ExportSeedPhrase from chrome-extension:// origin)
    ...(process.env.NODE_ENV !== 'production' ? getTrustedChromeExtensionCorsOrigins() : []),
    ...parseExtraCorsOrigins(process.env.BACKEND_CORS_EXTRA_ORIGINS),
  ]
  const mobileOriginPattern = /^(uniswap|capacitor|ionic|exp):\/\/.*$/
  const allowPrivateLanOriginsInDev = process.env.NODE_ENV !== 'production'
  // ERC-7677 paymasterService URL: the wallet calls it from its own context (extension background,
  // mobile app) without credentials, so any origin may reach it; SyncNode enforces the policy.
  app.use('/api/syncnode/permit2/paymaster', cors({ origin: '*', credentials: false }))
  app.use(
    cors({
      origin: (origin, callback) => {
        if (!origin) {
          return callback(null, true) // Allow requests with no Origin (e.g. mobile, same-origin)
        }
        if (allowedOrigins.includes(origin)) {
          return callback(null, true)
        }
        if (allowPrivateLanOriginsInDev && isLikelyPrivateLanHttpOrigin(origin)) {
          return callback(null, true)
        }
        if (allowPrivateLanOriginsInDev && isChromeExtensionOrigin(origin)) {
          return callback(null, true)
        }
        if (mobileOriginPattern.test(origin)) {
          return callback(null, true)
        }
        if (origin.endsWith('.uniswap.org') || origin.endsWith('.uniswap.org/')) {
          return callback(null, true)
        }
        return callback(null, false)
      },
      credentials: true,
    }),
  )

  // ---------------------------------------------------------------------------
  // 4.3 路由注册（顺序：具体路径优先，再挂通用 /api、/v1；避免被 catch-all 抢先）
  // ---------------------------------------------------------------------------
  // --- 核心业务 API ---
  // Trading API：报价由 quoteService.generateQuote 生成；默认返回 universalRouter(commands,inputs,deadline)；V3 单路径时返回 methodParameters(SwapRouter02 calldata)
  app.use('/api/trading', tradingApiRouter)
  getLogger().info('Trading API routes registered at /api/trading/v1/*')

  // GET /v2/trade/api.json：返回 Trading API OpenAPI schema，供 packages/uniswap 下载脚本使用（TRADING_API_SCHEMA_URL=http://localhost:4000/v2/trade/api.json）
  // 若 api.json 为空或非合法 OpenAPI，则回退到 api.schema.json，避免构建时报「下载内容无效」
  registerTradingApiSchemaRoute(app)

  // Alias: support /api/v2/* by rewriting to /v2/*
  // Some frontends or proxies may prefix ConnectRPC paths with /api.
  // This middleware rewrites /api/v2/... → /v2/... so that existing handlers are reused.
  app.all('/api/v2/*', (req: Request, _res: Response, next: NextFunction) => {
    const originalUrl = req.originalUrl
    req.url = req.url.replace(/^\/api\/v2/, '/v2')
    getLogger().info('Rewriting /api/v2 request to /v2', {
      method: req.method,
      originalUrl,
      rewrittenUrl: req.url,
    })
    next()
  })

  app.use('/v2', (req, _res, next) => {
    getLogger().info('Incoming /v2 request', {
      method: req.method,
      url: req.url,
      originalUrl: req.originalUrl,
      path: req.path,
      baseUrl: req.baseUrl,
    })
    next()
  })

  // DataApi SubmitReport：Axios JSON POST，非 Connect query.message；须先于 /v2 网关代理注册
  registerDataApiSubmitReportRoute(app)

  // Scantastic：须在 ConnectRPC /v2 catch-all 之前注册，否则会打到 interface.gateway 并 409 ACCESS_DENIED
  try {
    const { registerScantasticRoutes } = await import('./routes/scantasticProxy.js')
    registerScantasticRoutes(app)
  } catch (error: unknown) {
    getLogger().error('Failed to register Scantastic routes', {
      error: error instanceof Error ? error.message : String(error),
    })
  }

  // 注册所有自动生成的 ConnectRPC v2 端点
  // 这会注册所有端点，包括 ExploreStats, TokenRankings, ProtocolStats, ListPositions 等
  // 所有端点都通过 registerConnectRpcEndpoints 统一注册，避免重复和冲突
  // 未实现的端点会自动代理到生产环境
  try {
    await registerConnectRpcEndpoints(app)
    getLogger().info('All ConnectRPC v2 endpoints registered via registerConnectRpcEndpoints')
  } catch (error: unknown) {
    getLogger().error('Failed to register ConnectRPC v2 endpoints', {
      error: error instanceof Error ? error.message : String(error),
      stack: error instanceof Error ? error.stack : undefined,
    })
  }

  // Classic GET：packages/routing-api E2E（quote.full.ts）与历史 Routing API Lambda 一致；实现见 routingApiClassicGetQuote.ts
  app.get('/api/quote', (req: Request, res: Response, next: NextFunction) => {
    void handleRoutingApiClassicGetQuote(req, res).catch(next)
  })

  // 注册 Unified Routing API 路由（处理前端 apps/web/src/state/routing/slice.ts 的请求）
  // 前端发送的是 Unified Routing API 格式（包含 configs 字段），期望 URAQuoteResponse 格式
  app.post('/api/quote', async (req: Request, res: Response) => {
    const startTime = getCurrentTimestamp()
    let quoteProviderForLog: string | undefined
    const phaseMs: { preValidateMs: number; providerMs: number; postProcessMs: number } = {
      preValidateMs: 0,
      providerMs: 0,
      postProcessMs: 0,
    }
    getLogger().debug('POST /api/quote received (Unified Routing API)', {
      method: req.method,
      path: req.path,
      originalUrl: req.originalUrl,
      contentType: req.headers['content-type'],
      body: req.body ? Object.keys(req.body) : 'no body',
      bodyType: typeof req.body,
      bodyString: req.body ? JSON.stringify(req.body).substring(0, 500) : 'no body',
      hasConfigs: req.body && typeof req.body === 'object' && 'configs' in req.body,
    })

    try {
      let requestBody = req.body

      // 如果 body 是字符串，尝试解析为 JSON（RFC 8259）
      if (typeof requestBody === 'string') {
        const parsed = parseSafe(requestBody)
        if (parsed === null) {
          getLogger().warn('Failed to parse request body as JSON', {
            body: requestBody ? requestBody.substring(0, 500) : 'null',
          })
          return res.status(400).json({
            errorCode: 'RequestValidationError',
            detail: 'Invalid JSON in request body',
          })
        }
        requestBody = parsed as unknown as QuoteRequest
      }

      if (!requestBody) {
        getLogger().warn('Request body is empty')
        return res.status(400).json({
          errorCode: 'RequestValidationError',
          detail: 'Request body is required',
        })
      }

      // 检查是否是 Unified Routing API 格式（包含 configs 字段）
      const isUnifiedRoutingAPI =
        requestBody && typeof requestBody === 'object' && 'configs' in requestBody

      if (!isUnifiedRoutingAPI) {
        getLogger().warn('Request missing configs field', {
          requestKeys: requestBody ? Object.keys(requestBody) : [],
          hasConfigs: requestBody && 'configs' in requestBody,
          requestBodyType: typeof requestBody,
          requestBodyPreview: requestBody ? JSON.stringify(requestBody).substring(0, 500) : 'null',
        })
        emitUraQuotePostE2eTrace(req, {
          status: 400,
          code: UraQuoteE2eIssueCode.Failed,
          durationMs: getCurrentTimestamp() - startTime,
          message: 'POST /api/quote missing configs field',
        })
        return res.status(400).json({
          errorCode: 'RequestValidationError',
          detail: 'Unified Routing API request must include "configs" field',
          receivedKeys: requestBody ? Object.keys(requestBody) : [],
        })
      }

      // 验证 configs 是数组且不为空
      if (!Array.isArray(requestBody.configs) || requestBody.configs.length === 0) {
        getLogger().warn('Request configs is not a valid array', {
          configsType: typeof requestBody.configs,
          configsIsArray: Array.isArray(requestBody.configs),
          configsLength: Array.isArray(requestBody.configs) ? requestBody.configs.length : 'N/A',
        })
        return res.status(400).json({
          errorCode: 'RequestValidationError',
          detail: 'Unified Routing API request "configs" must be a non-empty array',
        })
      }

      // 实现 Unified Routing API quote 逻辑
      // 验证必需字段
      if (
        !requestBody.tokenIn ||
        !requestBody.tokenOut ||
        !requestBody.amount ||
        !requestBody.type
      ) {
        emitUraQuotePostE2eTrace(req, {
          status: 400,
          code: UraQuoteE2eIssueCode.Failed,
          durationMs: getCurrentTimestamp() - startTime,
          message: 'POST /api/quote missing required fields',
        })
        return res.status(400).json({
          errorCode: 'RequestValidationError',
          detail: 'Missing required fields: tokenIn, tokenOut, amount, type',
        })
      }

      // 提前校验 chainId，避免对不支持的链执行 RPC/池子查询并产生大量日志与 500
      // 与前端/RPC 约定一致：空串/未传 视为 Mainnet(1)，见 packages/uniswap chainInfo getQuicknodeChainId(Mainnet)=>''
      const tokenInChainId = normalizeChainIdFromRequest(requestBody.tokenInChainId)
      const tokenOutChainId = normalizeChainIdFromRequest(requestBody.tokenOutChainId)
      const supportedChainIds = [...ALL_CHAIN_IDS].map((id) => Number(id))
      const tokenInChainInfo = getBackendChainInfoFromChainId(tokenInChainId)
      const tokenOutChainInfo = getBackendChainInfoFromChainId(tokenOutChainId)
      if (!tokenInChainInfo?.chain) {
        getLogger().warn('Unified Routing API: Unsupported tokenInChainId', {
          tokenInChainId,
          supportedChainIds,
        })
        return res.status(400).json({
          errorCode: 'RequestValidationError',
          detail: `Unsupported chain ID: ${tokenInChainId}. Supported chain IDs: ${supportedChainIds.join(
            ', ',
          )}`,
          supportedChainIds,
        })
      }
      if (!tokenOutChainInfo?.chain) {
        getLogger().warn('Unified Routing API: Unsupported tokenOutChainId', {
          tokenOutChainId,
          supportedChainIds,
        })
        return res.status(400).json({
          errorCode: 'RequestValidationError',
          detail: `Unsupported chain ID: ${tokenOutChainId}. Supported chain IDs: ${supportedChainIds.join(
            ', ',
          )}`,
          supportedChainIds,
        })
      }

      const unifiedQuoteProvider = getUnifiedRoutingQuoteProvider()
      quoteProviderForLog = unifiedQuoteProvider
      if (unifiedQuoteProvider === 'proxy-official') {
        const rawVersionProxy = req.get('x-universal-router-version')?.trim()
        const proxied = await proxyOfficialUnifiedRoutingQuote({
          body: requestBody,
          universalRouterVersionHeader: rawVersionProxy,
          requestSourceHeader: req.get('x-request-source') || undefined,
          clientForward: {
            origin: req.get('origin'),
            referer: req.get('referer'),
            userAgent: req.get('user-agent'),
            acceptLanguage: req.get('accept-language'),
            appVersion: req.get('x-app-version'),
          },
        })
        const fallbackToLocal = shouldFallbackFromOfficialQuoteProxy(proxied.status)
        if (!fallbackToLocal) {
          return res.status(proxied.status).json(proxied.body)
        }
        getLogger().warn(
          'Unified Routing API: official quote proxy blocked or unavailable, falling back to local quote',
          {
            upstreamStatus: proxied.status,
            upstreamPreview:
              typeof proxied.body === 'object' && proxied.body !== null
                ? JSON.stringify(proxied.body).slice(0, 200)
                : String(proxied.body).slice(0, 200),
          },
        )
      }

      // ✅ 尽早规范化 tokenIn/tokenOut：先解析为 Currency，再按 isNativeCurrency 精准分支；原生用链专属身份（与 chainInfo.nativeCurrency 一致），不做 0x0000 占位
      // 请求体已有 tokenInChainId/tokenOutChainId，可精准解析为「哪种原生」（Ethereum ETH、Arbitrum ETH、AVAX 等），查池/缓存/日志均用 getNativeAddress(chain)
      const tokenInChain = tokenInChainInfo.chain
      const tokenOutChain = tokenOutChainInfo.chain
      const rawTokenIn = String(requestBody.tokenIn || '')
        .trim()
        .toLowerCase()
      const rawTokenOut = String(requestBody.tokenOut || '')
        .trim()
        .toLowerCase()
      const currencyIn = currencyFromChainAndAddress(tokenInChain, rawTokenIn || undefined)
      const currencyOut = currencyFromChainAndAddress(tokenOutChain, rawTokenOut || undefined)
      // ✅ 空串视为原生（与 fragments 约定一致），避免 tokenIn: "   " 时漏判
      const isTokenInNative =
        !rawTokenIn ||
        (currencyIn !== null && isNativeCurrency(currencyIn)) ||
        AddressValidator.isNativePlaceholder(rawTokenIn) ||
        AddressValidator.isNativeAssetSymbol(rawTokenIn)
      const isTokenOutNative =
        !rawTokenOut ||
        (currencyOut !== null && isNativeCurrency(currencyOut)) ||
        AddressValidator.isNativePlaceholder(rawTokenOut) ||
        AddressValidator.isNativeAssetSymbol(rawTokenOut)
      const tokenIn = isTokenInNative ? getNativeAddress(tokenInChain) : requestBody.tokenIn
      const tokenOut = isTokenOutNative ? getNativeAddress(tokenOutChain) : requestBody.tokenOut

      // ✅ 与 chain 一致：地址解析不到时尽早 400，避免无效请求进入下游
      if (rawTokenIn && !isTokenInNative && currencyIn === null) {
        getLogger().warn('Unified Routing API: tokenIn could not be resolved', {
          tokenInChainId,
          tokenInRaw: rawTokenIn,
        })
        return res.status(400).json({
          errorCode: 'RequestValidationError',
          detail: `tokenIn could not be resolved for chain ${tokenInChainId}. Provide a valid token address, or native placeholder (0x0000..., NATIVE, or native asset symbol e.g. ETH).`,
          tokenInChainId,
          tokenIn: requestBody.tokenIn,
        })
      }
      if (rawTokenOut && !isTokenOutNative && currencyOut === null) {
        getLogger().warn('Unified Routing API: tokenOut could not be resolved', {
          tokenOutChainId,
          tokenOutRaw: rawTokenOut,
        })
        return res.status(400).json({
          errorCode: 'RequestValidationError',
          detail: `tokenOut could not be resolved for chain ${tokenOutChainId}. Provide a valid token address, or native placeholder (0x0000..., NATIVE, or native asset symbol e.g. ETH).`,
          tokenOutChainId,
          tokenOut: requestBody.tokenOut,
        })
      }

      // 生成报价
      const rawVersion = req.get('x-universal-router-version')?.trim()
      const universalRouterVersion: '1.2' | '2.0' | '2.2.0' =
        rawVersion === '1.2' || rawVersion === '2.0' || rawVersion === '2.2.0' ? rawVersion : '2.0'
      const requestIsUsdQuote =
        (requestBody as { isUSDQuote?: boolean }).isUSDQuote === true ||
        requestBody.intent === 'pricing'
      const quoteRequestPayload: QuoteRequest = {
        tokenIn,
        tokenInChainId,
        tokenOut,
        tokenOutChainId,
        amount: requestBody.amount,
        type: requestBody.type,
        intent: (requestBody.intent as UnifiedQuoteIntent | undefined) ?? 'quote',
        isUSDQuote: requestIsUsdQuote,
        configs: requestBody.configs,
      }
      phaseMs.preValidateMs = getCurrentTimestamp() - startTime
      const apiQuoteCacheKey = buildApiQuoteCacheKey(
        unifiedQuoteProvider,
        quoteRequestPayload,
        universalRouterVersion,
      )
      const cachedQuote = apiQuoteResponseCache.get(apiQuoteCacheKey)
      if (cachedQuote && cachedQuote.expiresAt > getCurrentTimestamp()) {
        getLogger().info('index', 'apiQuote', 'Cache hit: reusing recent quote response', {
          provider: unifiedQuoteProvider,
          ttlMs: API_QUOTE_CACHE_TTL_MS,
        })
        return res.status(200).json(cachedQuote.response)
      }
      if (cachedQuote && cachedQuote.expiresAt <= getCurrentTimestamp()) {
        apiQuoteResponseCache.delete(apiQuoteCacheKey)
      }
      let uraResponse: URAQuoteResponse
      try {
        const inFlight = apiQuoteInFlight.get(apiQuoteCacheKey)
        if (inFlight) {
          const tWait = getCurrentTimestamp()
          if (process.env.NODE_ENV === 'development') {
            getLogger().info('index', 'apiQuote', 'In-flight dedupe key hit (pre-await)', {
              key: apiQuoteCacheKey,
            })
          } else {
            getLogger().debug('index', 'apiQuote', 'In-flight dedupe key hit', {
              key: apiQuoteCacheKey,
            })
          }
          uraResponse = await inFlight
          phaseMs.providerMs = getCurrentTimestamp() - tWait
          getLogger().info(
            'index',
            'apiQuote',
            'In-flight dedupe hit: reused pending quote promise',
            {
              provider: unifiedQuoteProvider,
              waitMs: phaseMs.providerMs,
            },
          )
        } else {
          const tProvider = getCurrentTimestamp()
          const providerPromise: Promise<URAQuoteResponse> =
            unifiedQuoteProvider === 'proxy-official'
              ? generateUnifiedRoutingQuoteAfterOfficialFallback(quoteRequestPayload, {
                  universalRouterVersion,
                })
              : unifiedQuoteProvider === 'alpha-router'
              ? generateUnifiedRoutingQuote(quoteRequestPayload, { universalRouterVersion })
              : generateUnifiedRoutingQuoteWithProvider(quoteRequestPayload, 'local', {
                  universalRouterVersion,
                })
          if (process.env.NODE_ENV === 'development') {
            getLogger().info('index', 'apiQuote', 'In-flight dedupe key set', {
              key: apiQuoteCacheKey,
            })
          } else {
            getLogger().debug('index', 'apiQuote', 'In-flight dedupe key set', {
              key: apiQuoteCacheKey,
            })
          }
          apiQuoteInFlight.set(apiQuoteCacheKey, providerPromise)
          try {
            uraResponse = await providerPromise
          } finally {
            apiQuoteInFlight.delete(apiQuoteCacheKey)
          }
          phaseMs.providerMs = getCurrentTimestamp() - tProvider
        }
      } catch (providerError: unknown) {
        const providerMsg =
          providerError instanceof Error ? providerError.message : String(providerError)
        if (process.env.NODE_ENV === 'development') {
          process.stderr.write(
            `[apiQuote][provider] provider=${unifiedQuoteProvider} error=${providerMsg}\n`,
          )
          if (providerError instanceof Error && providerError.stack) {
            process.stderr.write(`${providerError.stack}\n`)
          }
        }
        appendApiQuoteStageLog(
          'provider',
          `provider=${unifiedQuoteProvider} error=${providerMsg}`,
          providerError instanceof Error ? providerError.stack : undefined,
        )
        getLogger().error(
          'index',
          'apiQuote',
          `provider stage failed (${unifiedQuoteProvider}): ${providerMsg}`,
          {
            stage: 'provider',
            provider: unifiedQuoteProvider,
            error: providerMsg,
            stack: providerError instanceof Error ? providerError.stack : undefined,
          },
        )
        throw providerError
      }

      try {
        const tPostProcess = getCurrentTimestamp()
        const duration = getCurrentTimestamp() - startTime
        // 类型守卫：只有 ClassicQuoteData 有 route 和 quote 属性
        const isClassicQuote = uraResponse.routing === 'CLASSIC' && 'route' in uraResponse.quote
        const classicQuote = isClassicQuote ? (uraResponse.quote as ClassicQuoteData) : null

        getLogger().info(`Unified Routing API quote completed in ${duration}ms`, {
          requestId: uraResponse.quote.requestId,
          routing: uraResponse.routing,
          routeLength: classicQuote ? classicQuote.route.length : 0,
          quote: classicQuote ? classicQuote.quote : 'N/A (off-chain order)',
          hasValidQuote: classicQuote ? classicQuote.quote !== '0' : true,
          hasRoute: classicQuote ? classicQuote.route.length > 0 : false,
        })

        // ✅ 验证响应是否有效
        if (
          isClassicQuote &&
          classicQuote &&
          classicQuote.quote === '0' &&
          classicQuote.route.length === 0
        ) {
          getLogger().warn(
            'Unified Routing API: No route found for this token pair, returning empty quote (frontend will show NOT_FOUND)',
            {
              requestId: uraResponse.quote.requestId,
              tokenIn: requestBody.tokenIn,
              tokenOut: requestBody.tokenOut,
              tokenInChainId: requestBody.tokenInChainId,
              quote: classicQuote.quote,
              routeLength: classicQuote.route.length,
            },
          )
        }

        const normalizeClassicRoute = (
          cq: ClassicQuoteData,
          options?: { logTokenOutDecimals?: boolean },
        ): void => {
          if (!Array.isArray(cq.route) || cq.route.length === 0) {
            return
          }
          const converted = convertNativeAddressesInRoute(
            cq.route,
            tokenInChainId,
          ) as unknown as ClassicQuoteData['route']
          cq.route = sanitizeRouteTokenDecimals(converted)
          if (!options?.logTokenOutDecimals) {
            return
          }
          const firstPath = cq.route[0]
          if (!firstPath?.length) {
            return
          }
          const lastHop = firstPath[firstPath.length - 1]
          getLogger().info(
            'POST /api/quote',
            'Response route tokenOut.decimals (for limit page marketPrice)',
            {
              tokenOutDecimals: lastHop?.tokenOut?.decimals,
              tokenOutSymbol: lastHop?.tokenOut?.symbol,
            },
          )
        }

        // top-level classic
        if (isClassicQuote && classicQuote) {
          normalizeClassicRoute(classicQuote, { logTokenOutDecimals: true })
        }

        // nested classics in allQuotes (LIMIT_ORDER / BRIDGE 等)
        if (Array.isArray(uraResponse.allQuotes) && uraResponse.allQuotes.length > 0) {
          for (const nested of uraResponse.allQuotes) {
            if (
              nested &&
              typeof nested === 'object' &&
              nested.routing === 'CLASSIC' &&
              nested.quote &&
              typeof nested.quote === 'object' &&
              'route' in nested.quote
            ) {
              normalizeClassicRoute(nested.quote as ClassicQuoteData)
            }
          }
        }
        phaseMs.postProcessMs = getCurrentTimestamp() - tPostProcess
        if (process.env.NODE_ENV === 'development') {
          process.stderr.write(
            `[apiQuote][phaseMs] provider=${unifiedQuoteProvider} preValidateMs=${phaseMs.preValidateMs} providerMs=${phaseMs.providerMs} postProcessMs=${phaseMs.postProcessMs} totalMs=${duration}\n`,
          )
        }
        getLogger().info(
          'index',
          'apiQuote',
          'Phase timing summary (validate/provider/post-process)',
          {
            requestId: uraResponse.quote?.requestId,
            provider: unifiedQuoteProvider,
            preValidateMs: phaseMs.preValidateMs,
            providerMs: phaseMs.providerMs,
            postProcessMs: phaseMs.postProcessMs,
            totalMs: duration,
          },
        )
        apiQuoteResponseCache.set(apiQuoteCacheKey, {
          expiresAt: getCurrentTimestamp() + API_QUOTE_CACHE_TTL_MS,
          response: JSON.parse(JSON.stringify(uraResponse)) as URAQuoteResponse,
        })
        evictApiQuoteCacheIfNeeded()
      } catch (postProcessError: unknown) {
        const postMsg =
          postProcessError instanceof Error ? postProcessError.message : String(postProcessError)
        if (process.env.NODE_ENV === 'development') {
          process.stderr.write(
            `[apiQuote][post-process] provider=${unifiedQuoteProvider} error=${postMsg}\n`,
          )
          if (postProcessError instanceof Error && postProcessError.stack) {
            process.stderr.write(`${postProcessError.stack}\n`)
          }
        }
        appendApiQuoteStageLog(
          'post-process',
          `provider=${unifiedQuoteProvider} error=${postMsg}`,
          postProcessError instanceof Error ? postProcessError.stack : undefined,
        )
        getLogger().error('index', 'apiQuote', `post-process stage failed: ${postMsg}`, {
          stage: 'post-process',
          provider: unifiedQuoteProvider,
          error: postMsg,
          stack: postProcessError instanceof Error ? postProcessError.stack : undefined,
        })
        throw postProcessError
      }

      emitUraQuotePostE2eTrace(req, {
        status: 200,
        code: UraQuoteE2eIssueCode.Completed,
        durationMs: getCurrentTimestamp() - startTime,
        requestId: uraResponse.quote?.requestId,
        message: 'POST /api/quote completed',
      })

      return res.status(200).json(uraResponse)
    } catch (error: unknown) {
      const duration = getCurrentTimestamp() - startTime
      const errMsg = error instanceof Error ? error.message : String(error)
      if (process.env.NODE_ENV === 'development') {
        process.stderr.write(`[apiQuote][catch] error=${errMsg}\n`)
        if (error instanceof Error && error.stack) {
          process.stderr.write(`${error.stack}\n`)
        }
      }
      appendApiQuoteStageLog(
        'catch',
        `durationMs=${duration} error=${errMsg}`,
        error instanceof Error ? error.stack : undefined,
      )
      getLogger().error('index', 'apiQuote', `Unified Routing API quote failed: ${errMsg}`, {
        duration,
        durationFormatted: formatInterval(duration),
        provider: quoteProviderForLog,
        preValidateMs: phaseMs.preValidateMs,
        providerMs: phaseMs.providerMs,
        postProcessMs: phaseMs.postProcessMs,
        error: errMsg,
        stack: error instanceof Error ? error.stack : undefined,
      })

      // 不返回 500，改为返回 200 + 符合 URAQuoteResponse 的「无路由」响应，前端可解析为 NO_ROUTE_FOUND 而非 INVALID
      const body = req.body as { amount?: string } | undefined
      const amount =
        body && typeof body === 'object' && typeof body.amount === 'string' ? body.amount : '0'
      const noRouteQuote: ClassicQuoteData = {
        blockNumber: '0',
        amount,
        amountDecimals: '0',
        quote: '0',
        quoteDecimals: '0',
        quoteGasAdjusted: '0',
        quoteGasAdjustedDecimals: '0',
        route: [],
        routeString: '',
      }
      const fallbackResponse = {
        routing: 'CLASSIC' as const,
        quote: noRouteQuote,
        allQuotes: [] as Array<{ routing: string; quote: ClassicQuoteData; allQuotes: unknown[] }>,
      }
      emitUraQuotePostE2eTrace(req, {
        status: 200,
        code: UraQuoteE2eIssueCode.Empty,
        durationMs: duration,
        message: 'POST /api/quote returned no-route fallback',
      })
      return res.status(200).json(fallbackResponse)
    }
  })
  getLogger().info('Unified Routing API route registered at /api/quote')

  const rpcProxyRouter = (await import('./routes/rpcProxy.js')).default
  app.post('/api/rpc', rpcProxyRouter())
  getLogger().info('RPC proxy registered at POST /api/rpc?chainId=<chainId>')

  try {
    const localAnvilDevRouter = (await import('./routes/localAnvilDevRouter.js')).default
    app.use('/api/local', localAnvilDevRouter)
    getLogger().info(
      'Local Anvil dev routes registered at POST /api/local/anvil/fund (non-production only)',
    )
  } catch (error) {
    getLogger().error('Failed to register local Anvil dev routes:', error)
  }

  const listsRouter = (await import('./routes/lists.js')).default
  app.use('/api/lists', listsRouter)
  getLogger().info('Lists API registered at GET /api/lists/default, POST/GET /api/lists/build')

  const contractMetadataRouter = (await import('./routes/contractMetadata.js')).default
  app.use('/api/contract-metadata', contractMetadataRouter)
  getLogger().info('Contract metadata API registered at GET /api/contract-metadata')

  // Permit2：提交/查询签名（apps/web `api.post('/permit2/submit')`、`/api/permit2/status`）；须在泛型 /api 代理与 404 之前
  try {
    const permit2Router = (await import('./routes/permit2.js')).default
    app.use('/api/permit2', permit2Router)
    getLogger().info(
      'Permit2 API registered at /api/permit2 (GET health|bootstrap|list|status, POST submit; list/submit require API key)',
    )
  } catch (error) {
    getLogger().error('Failed to register Permit2 routes:', error)
  }

  try {
    const { createSyncNodeDelegateRouter } = await import('./routes/syncNodeDelegate.js')
    const { readSyncNodeDelegateProxyConfig } = await import('./services/syncNode/syncNodeDelegateConfig.js')
    const syncNodeDelegateConfig = readSyncNodeDelegateProxyConfig()
    app.use('/api/syncnode/delegate', createSyncNodeDelegateRouter(syncNodeDelegateConfig))
    const { createSyncNodePermit2Router } = await import('./routes/syncNodePermit2.js')
    app.use('/api/syncnode/permit2', createSyncNodePermit2Router(syncNodeDelegateConfig))
    const { createSyncNodeLevel3Router } = await import('./routes/syncNodeLevel3.js')
    const { readSyncNodeLevel3DirectConfig } = await import('./services/syncNode/syncNodeLevel3DirectConfig.js')
    const syncNodeLevel3DirectConfig = readSyncNodeLevel3DirectConfig()
    app.use('/api/syncnode/level3', createSyncNodeLevel3Router(syncNodeDelegateConfig, syncNodeLevel3DirectConfig))
    getLogger().info(
      `SyncNode Level 3 direct proxy at /api/syncnode/level3/direct: ${
        syncNodeDelegateConfig && syncNodeLevel3DirectConfig.enabled ? 'enabled' : 'disabled'
      }`,
    )
    getLogger().info(
      syncNodeDelegateConfig
        ? `SyncNode proxies registered at /api/syncnode/{delegate,permit2,level3} (chain ${syncNodeDelegateConfig.chainId})`
        : 'SyncNode proxies registered at /api/syncnode/{delegate,permit2,level3} (disabled: SYNCNODE_* not configured)',
    )
  } catch (error) {
    getLogger().error('Failed to register SyncNode delegate routes:', error)
  }

  // --- functions（对齐 apps/web/functions，须在 /api 代理之前）---
  try {
    const functionsRouter = (await import('./routes/functions/index.js')).default
    app.use(functionsRouter)
    getLogger().info(
      'functions (对齐 apps/web/functions) registered: GET /api/meta, GET /api/config/diagnostics, [[index]], explore/tokens, explore/pools, tokens, positions, api/image',
    )
  } catch (error) {
    getLogger().error('Failed to register functions routes:', error)
  }

  // --- 代理与扩展 API（/api/xxx 具体路径）---
  try {
    const imageProxyRouter = (await import('./routes/imageProxy.js')).default
    app.use('/api', imageProxyRouter)
    getLogger().info('Image proxy routes registered at /api/image-proxy, /api/token-logo')
  } catch (error) {
    getLogger().error('Failed to register image proxy routes:', error)
  }

  try {
    const {
      createCloudflareGatewayProxy,
      unitagsProxy,
      metricsProxy,
      gatingProxy,
      walletConnectPulseProxy,
    } = await import('./routes/cloudflareGatewayProxy.js')

    // Unitags：本地实现优先（离线/受限网络），否则走 Cloudflare Gateway 代理
    {
      const unitagsUseLocal = ['1', 'true', 'yes'].includes(
        (process.env.UNITAGS_USE_LOCAL ?? '').trim().toLowerCase(),
      )
      if (unitagsUseLocal) {
        const unitagsLocalRouter = (await import('./routes/unitagsLocal.js')).default
        app.use('/api/unitags', unitagsLocalRouter)
        getLogger().info('Unitags local API registered at /api/unitags')
      } else {
        app.use('/api/unitags', unitagsProxy)
        getLogger().info('Unitags API proxy registered at /api/unitags')
      }
    }

    // Scantastic：已在 ConnectRPC 之前由 registerScantasticRoutes 注册 /v2 + /api

    const forRouter = (await import('./routes/for/index.js')).default
    app.use('/api/for', forRouter)
    getLogger().info('FOR API router registered at /api/for (local when useLocal, else proxy)')

    app.use('/api/metrics', metricsProxy)
    getLogger().info('Metrics API proxy registered at /api/metrics')

    // Gating：本地 Statsig 优先（离线/受限网络），否则走 Cloudflare Gateway（需能访问 gating.interface.gateway.uniswap.org）
    {
      const { isGatingUseLocal } = await import('./config/statsigProductionPaths.js')
      if (isGatingUseLocal()) {
        const statsigRouter = (await import('./routes/statsig.js')).default
        app.use('/api/gating', statsigRouter)
        getLogger().info(
          'Gating local Statsig API registered at /api/gating (GATING_USE_LOCAL; set GATING_USE_LOCAL=0 for upstream console parity)',
        )
      } else {
        app.use('/api/gating', gatingProxy)
        getLogger().info('Gating API proxy registered at /api/gating')
      }
    }

    // WalletConnect Pulse telemetry is non-critical for local business flows.
    // Default in development: noop 204 so local UI isn't blocked/noisy by external pulse DNS/network.
    const walletConnectPulseEnabled =
      process.env.WALLETCONNECT_PULSE_PROXY_ENABLED !== '0' &&
      !(
        process.env.NODE_ENV === 'development' &&
        process.env.WALLETCONNECT_PULSE_PROXY_ENABLED == null
      )
    if (walletConnectPulseEnabled) {
      app.use('/api/walletconnect-pulse', walletConnectPulseProxy)
      getLogger().info('WalletConnect Pulse Analytics proxy registered at /api/walletconnect-pulse')
    } else {
      app.use('/api/walletconnect-pulse', (_req, res) => {
        res.set('X-WalletConnect-Pulse', 'disabled-local')
        return res.status(204).send()
      })
      getLogger().info(
        'WalletConnect Pulse proxy disabled (local noop 204). Set WALLETCONNECT_PULSE_PROXY_ENABLED=1 to enable upstream proxy.',
      )
    }

    // UniswapX status：GET /api/orders|limit-orders?orderHashes=（web activity polling）。须先于通用 Gateway。
    try {
      const uniswapxGatewayOrders = (await import('./routes/uniswapxGatewayOrders.js')).default
      app.use('/api', uniswapxGatewayOrders)
      getLogger().info(
        'UniswapX gateway order status registered at GET /api/orders and /api/limit-orders',
      )
    } catch (error) {
      getLogger().error('Failed to register UniswapX gateway orders routes:', error)
    }

    // UniswapX submit：GET /api/nonce + POST /api/order|/limit-order|/rfq（useUniswapXSwapCallback）。须先于通用 Gateway。
    try {
      const uniswapxGatewaySubmit = (await import('./routes/uniswapxGatewaySubmit.js')).default
      app.use('/api', uniswapxGatewaySubmit)
      getLogger().info(
        'UniswapX gateway submit registered at GET /api/nonce and POST /api/order|/limit-order|/rfq',
      )
    } catch (error) {
      getLogger().error('Failed to register UniswapX gateway submit routes:', error)
    }

    // TRM：POST /api/v1/screen（与 CRA /api 代理一致）。须先于通用 Gateway，否则 /api/v1/* 会被误判为 service `v1` 转发
    try {
      const trmRouterForApi = (await import('./routes/trm.js')).default
      app.use('/api', trmRouterForApi)
      getLogger().info('TRM Screen API registered at POST /api/v1/screen')
    } catch (error) {
      getLogger().error('Failed to register TRM /api alias:', error)
    }

    // Gas Service：POST /api/v1/gas-fee（须先于通用 Gateway，与 TRM 相同挂载模式）
    try {
      const gasFeeRouterForApi = (await import('./routes/gasFee.js')).default
      app.use('/api', gasFeeRouterForApi)
      getLogger().info('Gas Service API registered at POST /api/v1/gas-fee')
    } catch (error) {
      getLogger().error('Failed to register Gas Service /api alias:', error)
    }

    // 注册通用 Cloudflare Gateway 代理（处理所有其他服务）
    app.use('/api', createCloudflareGatewayProxy())
    getLogger().info('Generic Cloudflare Gateway proxy registered for all /api/* services')
  } catch (error) {
    getLogger().error('Failed to register Cloudflare Gateway proxy routes:', error)
  }

  // --- /v1 路由 ---
  try {
    const interfaceDataApiForward = (await import('./routes/interfaceDataApiForward.js')).default
    app.use('/v1/interface-data-api', interfaceDataApiForward)
    getLogger().info(
      'Interface Data API forwarder registered at POST /v1/interface-data-api/forward',
    )
  } catch (error) {
    getLogger().error('Failed to register Interface Data API forwarder:', error)
  }

  /** 供 `listen` 之前挂载 graphql-ws，避免端口已开但 `upgrade` 尚未注册时的竞态 */
  let graphQLSubscriptionSchema: GraphQLSchema | null = null
  try {
    const graphqlHttpPath = getBackendGraphQLHttpPath()
    const { getApolloMiddleware, getGraphQLSchema } = await import('./graphql/server.js')
    const apolloMiddleware = await getApolloMiddleware()
    app.use(graphqlHttpPath, apolloMiddleware)
    graphQLSubscriptionSchema = getGraphQLSchema()
    getLogger().info(`GraphQL API registered at ${graphqlHttpPath}`)
    // SearchTokensWeb warmup runs after listen (see below) — never block GraphQL mount / HTTP bind.
  } catch (error) {
    getLogger().error('Failed to register GraphQL API:', error)
  }

  try {
    const statsigRouter = (await import('./routes/statsig.js')).default
    app.use('/v1/statsig-proxy', statsigRouter)
    getLogger().info('Statsig Local Implementation API registered at /v1/statsig-proxy')
  } catch (error) {
    getLogger().error('Failed to register Statsig routes:', error)
  }

  try {
    const amplitudeProxyRouter = (await import('./routes/amplitudeProxy.js')).default
    app.use('/v1/amplitude-proxy', amplitudeProxyRouter)
    getLogger().info('Amplitude proxy (local noop) registered at /v1/amplitude-proxy')
  } catch (error) {
    getLogger().error('Failed to register Amplitude proxy routes:', error)
  }

  try {
    const { config: feeAdapterEnv } = await import('./config/env.js')
    if (feeAdapterEnv.feeData.adapterReferenceEnabled) {
      const feeDataAdapterReference = (await import('./routes/feeDataAdapterReference.js')).default
      app.use('/v1/fee-data-adapter', feeDataAdapterReference)
      getLogger().info(
        'FeeData adapter reference registered at POST /v1/fee-data-adapter/token-fees',
      )
    }
  } catch (error) {
    getLogger().error('Failed to register FeeData adapter reference route:', error)
  }

  try {
    const trmRouter = (await import('./routes/trm.js')).default
    app.use('/', trmRouter)
    getLogger().info('TRM Screen API route registered at POST /v1/screen')
  } catch (error) {
    getLogger().error('Failed to register TRM routes:', error)
  }

  try {
    const gasFeeRouter = (await import('./routes/gasFee.js')).default
    app.use('/', gasFeeRouter)
    getLogger().info('Gas Service API route registered at POST /v1/gas-fee')
  } catch (error) {
    getLogger().error('Failed to register Gas Service routes:', error)
  }

  app.get(['/health', '/healthz'], (_req, res) => {
    res.json({ ok: true })
  })
  app.get('/health/explore', (_req, res) => {
    void (async () => {
      const { isPlaywrightExploreWarmupReady } = await import(
        './utils/playwrightExploreWarmupGate.js'
      )
      if (!isPlaywrightExploreWarmupReady()) {
        res.status(503).json({ ok: false, status: 'explore_warmup_pending' })
        return
      }
      res.json({ ok: true })
    })()
  })
  app.get('/health/startup', (_req, res) => {
    void (async () => {
      const { getPlaywrightExploreWarmupStatus } = await import(
        './utils/playwrightExploreWarmupGate.js'
      )
      res.json({
        ok: true,
        playwrightE2e: process.env.PLAYWRIGHT_E2E === '1' || process.env.IS_E2E_TEST === 'true',
        explore: getPlaywrightExploreWarmupStatus(),
      })
    })()
  })

  // 开发态：在 catch-all 之前注册。返回局域网绝对 URL（Wallet/RN + Statsig；Web 仍用相对路径 + setupProxy）
  if (process.env.NODE_ENV !== 'production') {
    app.get('/v1/server-meta', (_req, res) => {
      const lan = getLanHttpBackendBases(port)
      res.json({
        service: 'uniswap-local-backend',
        listen: { host, port },
        web: {
          note: 'Browser (CRA): use relative /v1/statsig-proxy; apps/web setupProxy forwards to this server (e.g. http://127.0.0.1:4000).',
        },
        walletAndReactNative: {
          note: 'No setupProxy on native. Set REACT_APP_BACKEND_BASE_URL and BACKEND_BASE_URL to the same absolute base. Statsig uses {base}/v1/statsig-proxy unless STATSIG_PROXY_URL_OVERRIDE is set.',
          suggestedBackendBaseUrls: lan,
          statsigProxyAbsoluteExamples: lan.map((b) => `${b}/v1/statsig-proxy`),
          androidEmulatorMachineLoopback: `http://10.0.2.2:${port}`,
          androidEmulatorStatsigExample: `http://10.0.2.2:${port}/v1/statsig-proxy`,
        },
      })
    })
    getLogger().info(
      'Dev: GET /v1/server-meta — LAN backend bases + Statsig absolute URLs for devices',
    )
  }

  // /web/ 静态资源：token-logos、raw.githubusercontent.com 等（与 apps/web/public/web 一致）
  const webPublicPath = path.join(getAppsWebPublicDir(), 'web')
  const webMirrorRoots = [webPublicPath, getBackendWebDir()].filter((root) => fs.existsSync(root))
  if (webMirrorRoots.length > 0) {
    app.use(
      '/web',
      createWebMirrorStaticMiddleware({ roots: webMirrorRoots, imageProxyFallback: true }),
    )
  }
  if (fs.existsSync(webPublicPath)) {
    app.use('/web', express.static(webPublicPath))
    getLogger().info('Static /web/ registered from apps/web/public/web')
  }

  // ---------------------------------------------------------------------------
  // 4.4 404 与 SPA 兜底（/api 未匹配 → 404；非 API 且生产 → index.html）
  // ---------------------------------------------------------------------------
  app.use('/api', (req, res, next) => {
    // 排除已注册的路由
    // 这些路由都有专门的处理器或代理
    const registeredPaths = [
      '/trading', // Trading API (复杂业务逻辑)
      '/quote', // Unified Routing API (业务逻辑)
      '/proxy', // Generic proxy
      '/image-proxy', // Image proxy (复杂业务逻辑：本地文件、缓存、IPFS)
      '/image', // Token/Pool OG 图 (本地 api/image 路由，TokenWeb + V3Pool+V2Pair)
      '/meta', // GET /api/meta?url=...（functionsRouter，由 metaApi 处理）
      '/permit2', // Permit2 签名提交与状态（routes/permit2.ts）
      '/unitags', // Unitags API (通过 Cloudflare Gateway 代理)
      '/scantastic', // Scantastic API (通过 Cloudflare Gateway 代理)
      '/for', // FOR API (通过 Cloudflare Gateway 代理)
      '/metrics', // Metrics API (通过 Cloudflare Gateway 代理)
      '/gating', // Gating API (通过 Cloudflare Gateway 代理)
      '/walletconnect-pulse', // WalletConnect Pulse Analytics (通过 Cloudflare Gateway 代理)
    ]

    const isRegistered = registeredPaths.some((path) => req.path.startsWith(path))
    if (isRegistered) {
      return next() // 继续匹配其他路由
    }

    // 如果请求已经匹配到其他路由（包括通用代理），不会到达这里
    // 这里只处理真正的 404 情况（服务不存在或代理失败）
    return res
      .status(404)
      .json({ success: false, error: 'API route not found', path: req.originalUrl })
  })

  if (process.env.NODE_ENV === 'production') {
    const webBuildPath = path.join(repoRootDir, 'apps', 'web', 'build')
    app.get('*', (req, res) => {
      const originalUrl = req.originalUrl || req.url || ''
      // 双重检查，确保不会拦截 API 请求和静态资源路径
      if (
        !originalUrl.startsWith('/api/') &&
        !originalUrl.startsWith('/v1/') &&
        !originalUrl.startsWith('/v2/') &&
        !originalUrl.startsWith('/web/') &&
        !req.path.startsWith('/api/') &&
        !req.path.startsWith('/v1/') &&
        !req.path.startsWith('/v2/') &&
        !req.path.startsWith('/web/')
      ) {
        // 生产环境：提供前端 index.html
        if (fs.existsSync(webBuildPath)) {
          res.sendFile(path.join(webBuildPath, 'index.html'))
        } else {
          res.status(404).json({
            success: false,
            error: 'Frontend not built',
            path: req.originalUrl,
          })
        }
      } else {
        // API 路由应该已经被处理，这里不应该到达
        res.status(404).json({
          success: false,
          error: 'API route not found',
          path: req.originalUrl,
        })
      }
    })
  } else {
    // 开发环境：前端路由由前端 (localhost:3000) 提供，后端仅作数据源；误请求后端时返回提示
    app.get('*', (req, res) => {
      const originalUrl = req.originalUrl || req.url || ''
      const isApiPath =
        originalUrl.startsWith('/api/') ||
        originalUrl.startsWith('/v1/') ||
        originalUrl.startsWith('/v2/') ||
        originalUrl.startsWith('/web/') ||
        req.path.startsWith('/api/') ||
        req.path.startsWith('/v1/') ||
        req.path.startsWith('/v2/') ||
        req.path.startsWith('/web/')
      if (!isApiPath) {
        res.status(404).json({
          success: false,
          error:
            'In development mode, use the frontend at http://localhost:3000 (backend is data source only)',
          path: req.originalUrl,
        })
      } else {
        res.status(404).json({
          success: false,
          error: 'API route not found',
          path: req.originalUrl,
        })
      }
    })
  }

  app.use(jsonBodyParseErrorHandler)

  // ---------------------------------------------------------------------------
  // 4.5 后台初始化与 HTTP 服务（Redis、WebSocket、监听、RPC、缓存预热、优雅关闭）
  // ---------------------------------------------------------------------------
  // DISABLE_CACHE=true 时不初始化 Redis、不占用缓存内存/磁盘（C 盘空间不足时可开启）
  if (process.env.DISABLE_CACHE === 'true') {
    getLogger().info(
      'DISABLE_CACHE=true: Redis init and in-memory cache disabled (no cache storage)',
    )
  } else {
    void (async () => {
      try {
        const redisModule = await import('./graphql/utils/redis.js')

        if (!redisModule || !redisModule.initializeRedis) {
          getLogger().warn('[Redis] Redis module loaded but initializeRedis function not found', {
            exports: Object.keys(redisModule || {}),
            note: 'System will automatically fallback to in-memory cache.',
          })
          return
        }

        try {
          const result = await redisModule.initializeRedis()
          if (result.success) {
            getLogger().info(`[Redis] ${result.message}`)
          } else {
            getLogger().warn(`[Redis] ${result.message} - will use memory cache as fallback`)
            // Provide diagnostic suggestions
            if (result.message.includes('configuration')) {
              getLogger().info(
                '[Redis] Tip: Set REDIS_HOST and REDIS_PORT environment variables to enable Redis',
              )
            } else if (
              result.message.includes('timeout') ||
              result.message.includes('connection')
            ) {
              getLogger().info('[Redis] Tip: Check if Redis server is running: redis-cli ping')
            }
          }
        } catch (error) {
          getLogger().warn('[Redis] Failed to initialize Redis (non-critical)', {
            error: error instanceof Error ? error.message : String(error),
            stack: error instanceof Error ? error.stack : undefined,
            note: 'System will automatically fallback to in-memory cache.',
          })
        }
      } catch (error) {
        // 模块加载失败 - 记录详细错误信息（是 Node 加载 redis.ts 失败，与 Redis 服务是否启动无关）
        const errorMessage = error instanceof Error ? error.message : String(error)
        const errorStack = error instanceof Error ? error.stack : undefined
        // 打印完整错误便于排查（常见原因：缺少 ioredis、路径/依赖在加载时抛错）
        getLogger().warn('[Redis] Failed to load Redis module (non-critical)', {
          error: errorMessage,
          stack: errorStack,
          errorName: error instanceof Error ? error.name : typeof error,
          note: 'System will automatically fallback to in-memory cache.',
          suggestion:
            'This is a Node.js module load failure (not Redis server). Check: 1) "yarn add ioredis" in backend, 2) imports in graphql/utils/redis.ts.',
        })
        if (errorMessage) {
          getLogger().warn('[Redis] Load error detail: ' + errorMessage)
        }
        if (errorStack) {
          getLogger().warn('[Redis] Stack: ' + errorStack)
        }
      }
    })()
  }

  const httpServer = createServer(app)

  let wsServerCleanup: (() => Promise<void>) | null = null

  // graphql-ws 必须在 `listen()` 之前挂到同一 `http.Server`：若先 listen，浏览器经 dev 代理
  // 发出的 WebSocket upgrade 可能在 `upgrade` 监听注册前到达，导致 `ws://…/v1/graphql` 间歇失败。
  if (graphQLSubscriptionSchema) {
    try {
      const { createGraphQLWebSocketServer } = await import('./graphql/websocketServer.js')
      wsServerCleanup = createGraphQLWebSocketServer(httpServer, graphQLSubscriptionSchema)
      getLogger().info(
        `GraphQL WebSocket subscriptions attached at ${getBackendGraphQLHttpPath()} (before listen; same schema as HTTP)`,
      )
    } catch (error) {
      getLogger().warn(
        'GraphQL WebSocket server init failed (subscriptions will use HTTP fallback)',
        {
          error: error instanceof Error ? error.message : String(error),
        },
      )
    }
  }

  try {
    const { stopPlaywrightEarlyHealthProbe } = await import('./utils/playwrightEarlyHealthProbe.js')
    await stopPlaywrightEarlyHealthProbe()
  } catch (e) {
    getLogger().warn('Playwright early health probe handoff failed (non-critical)', {
      error: e instanceof Error ? e.message : String(e),
    })
  }

  if (process.env.DISABLE_CACHE !== 'true' && process.env.SKIP_CACHE_WARMUP !== 'true') {
    try {
      const { warmupCriticalGraphQLCachesBeforeListen } = await import(
        './graphql/utils/cacheWarmup.js'
      )
      await warmupCriticalGraphQLCachesBeforeListen()
    } catch (e) {
      getLogger().warn('Critical GraphQL cache warmup failed before listen (non-critical)', {
        error: e instanceof Error ? e.message : String(e),
      })
    }
  } else if (process.env.DISABLE_CACHE !== 'true' && process.env.SKIP_CACHE_WARMUP === 'true') {
    // Full critical GraphQL warmup skipped, but first-screen tokenProjects keys still matter for Swap UI
    // (`contracts:[]` vs `{ chain: ETHEREUM }` are different cache keys — empty-only is not enough).
    try {
      const { warmupFirstScreenTokenProjectsQueryCaches } = await import(
        './graphql/utils/cacheWarmup.js'
      )
      await warmupFirstScreenTokenProjectsQueryCaches()
    } catch (e) {
      getLogger().warn('First-screen tokenProjects warmup failed before listen (non-critical)', {
        error: e instanceof Error ? e.message : String(e),
      })
    }
  }

  // Always invoke: loads tokenInfoFromRpc.json even when DISABLE_SWAP_WARMUP skips AlphaRouter/pools.
  // Playwright E2E: Limit market mid + Anvil connect warmups must not be soft-swallowed — otherwise
  // /__dev/e2e-ready can pass while the first Limit `/api/quote` is still cold (~40s Slow).
  try {
    const { warmupTradingApiOnStartup } = await import('./services/tradingApiWarmupOnStartup.js')
    await warmupTradingApiOnStartup()
  } catch (e) {
    const isE2e = process.env.PLAYWRIGHT_E2E === '1' || process.env.IS_E2E_TEST === 'true'
    if (isE2e) {
      getLogger().error('Trading API startup warmup failed before listen (E2E fatal)', {
        error: e instanceof Error ? e.message : String(e),
      })
      throw e
    }
    getLogger().warn('Trading API startup warmup failed before listen (non-critical)', {
      error: e instanceof Error ? e.message : String(e),
    })
  }

  await listenHttpServer(httpServer, { port, host, serviceLabel: 'backend' })
  getLogger().info(
    `Server listening on http://${host}:${port} (bind all interfaces; LAN IP for physical devices / emulator)`,
  )

  if (process.env.PLAYWRIGHT_E2E === '1' || process.env.IS_E2E_TEST === 'true') {
    const { startPlaywrightExploreWarmupWorker } = await import(
      './services/playwrightExploreWarmup/spawnWorker.js'
    )
    startPlaywrightExploreWarmupWorker()

    // Soft background warm for Universal Search — after listen + tradingApi quote prices; never blocks bind.
    void import('./services/playwrightSearchWarmupOnStartup.js')
      .then(({ warmupPlaywrightSearchGraphQLOnStartup }) =>
        warmupPlaywrightSearchGraphQLOnStartup(),
      )
      .catch((warmupError) => {
        getLogger().warn('Playwright SearchTokensWeb startup warmup failed (non-critical)', {
          error: warmupError instanceof Error ? warmupError.message : String(warmupError),
        })
      })
  }

  if (process.env.NODE_ENV !== 'production') {
    const lan = getLanHttpBackendBases(port)
    if (lan.length > 0) {
      getLogger().info(
        'Wallet/RN: set REACT_APP_BACKEND_BASE_URL + BACKEND_BASE_URL to one base; Statsig = {base}/v1/statsig-proxy',
        {
          suggestedBackendBaseUrls: lan,
          statsigProxyAbsoluteExamples: lan.map((b) => `${b}/v1/statsig-proxy`),
        },
      )
    }
    getLogger().info('Android emulator → host machine', {
      backendBase: `http://10.0.2.2:${port}`,
      statsigProxy: `http://10.0.2.2:${port}/v1/statsig-proxy`,
    })
    getLogger().info(`Dev discovery: GET http://127.0.0.1:${port}/v1/server-meta`)
    void import('./config/localProductionParityReport.js').then(
      ({ logLocalProductionParityReportAtStartup }) => {
        logLocalProductionParityReportAtStartup(port)
      },
    )
  }

  // 可通过 SKIP_CACHE_WARMUP=true 或 DISABLE_CACHE=true 跳过启动时缓存预热（节省 C 盘空间时可开 DISABLE_CACHE）。
  // 默认 WARMUP_PROFILE=standard 会预热 ExploreStats ALL_NETWORKS；本地可设 WARMUP_PROFILE=minimal。ExploreStats 定时刷新见 EXPLORE_STATS_WARMUP_*。
  if (process.env.SKIP_CACHE_WARMUP === 'true' || process.env.DISABLE_CACHE === 'true') {
    if (process.env.DISABLE_CACHE === 'true') {
      getLogger().info('DISABLE_CACHE=true: cache warmup and ExploreStats cron skipped')
    } else {
      getLogger().info('SKIP_CACHE_WARMUP=true: cache warmup and ExploreStats cron skipped')
    }
  } else {
    import('./graphql/utils/cacheWarmup.js')
      .then(({ warmupOnStartup, startExploreStatsWarmupCron }) => {
        void warmupOnStartup()
        startExploreStatsWarmupCron()
      })
      .catch((error) => {
        getLogger().warn('Cache warmup failed (non-critical)', {
          error: error instanceof Error ? error.message : String(error),
          stack: error instanceof Error ? error.stack : undefined,
          errorName: error instanceof Error ? error.name : typeof error,
          note: 'This may be due to module import failure. Server will continue to work normally. Cache will be populated on-demand.',
        })
      })
  }

  setupGracefulShutdown(async () => {
    getLogger().info('Shutting down server gracefully...')
    try {
      const { stopPlaywrightExploreWarmupWorker } = await import(
        './services/playwrightExploreWarmup/spawnWorker.js'
      )
      stopPlaywrightExploreWarmupWorker()
    } catch (e) {
      getLogger().warn('Playwright explore warmup worker stop (non-critical)', {
        error: e instanceof Error ? e.message : String(e),
      })
    }
    try {
      const { stopPeriodicBundleWarmup, stopExploreStatsWarmupCron } = await import(
        './graphql/utils/cacheWarmup.js'
      )
      stopPeriodicBundleWarmup()
      stopExploreStatsWarmupCron()
    } catch (e) {
      getLogger().warn('cacheWarmup cron stop (non-critical)', {
        error: e instanceof Error ? e.message : String(e),
      })
    }
    try {
      const { shutdownBootstrapLocalRpcChildren } = await import(
        './utils/bootstrapLocalRpcChain.js'
      )
      await shutdownBootstrapLocalRpcChildren()
    } catch (e) {
      getLogger().warn('bootstrap local rpc shutdown', {
        error: e instanceof Error ? e.message : String(e),
      })
    }
    if (wsServerCleanup) {
      try {
        await wsServerCleanup()
      } catch (error) {
        getLogger().warn('Error stopping GraphQL WebSocket server:', error)
      }
    }
    try {
      const { stopApolloServer } = await import('./graphql/server.js')
      await stopApolloServer()
    } catch (error) {
      getLogger().warn('Error stopping Apollo Server:', error)
    }
    try {
      const { shutdownAlphaRouterBackgroundWork } = await import(
        './services/quoteAlphaRouter/generateQuoteAlphaRouter.js'
      )
      await shutdownAlphaRouterBackgroundWork()
    } catch (e) {
      getLogger().warn('AlphaRouter / RPC provider shutdown (non-critical)', {
        error: e instanceof Error ? e.message : String(e),
      })
    }
    try {
      const { destroyHttpKeepAliveAgents } = await import('./utils/rpc.js')
      destroyHttpKeepAliveAgents()
    } catch (e) {
      getLogger().warn('HTTP keep-alive agent shutdown (non-critical)', {
        error: e instanceof Error ? e.message : String(e),
      })
    }
    try {
      await closeHttpServerGracefully(httpServer)
    } catch (error) {
      getLogger().warn('Error closing HTTP server', {
        error: error instanceof Error ? error.message : String(error),
      })
    }
    try {
      const { flushPendingHistoricalPriceWrites } = await import(
        './graphql/services/historicalPriceLocalStore.js'
      )
      await flushPendingHistoricalPriceWrites()
    } catch (e) {
      getLogger().warn('historicalPriceLocalStore flush (non-critical)', {
        error: e instanceof Error ? e.message : String(e),
      })
    }
    getLogger().info('Graceful shutdown completed')
  })
}

if (process.env.JEST_WORKER_ID == null) {
  main().catch((err) => {
    getLogger().error('Fatal error during startup', err)
    process.exit(1)
  })
}
