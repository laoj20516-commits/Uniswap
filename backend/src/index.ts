// 1. 环境变量：必须在任何会读取 process.env 的 import 之前加载（仅依赖 dotenv、path、getRepoRootDir）
import dotenv from 'dotenv'
import path from 'path'
import { getRepoRootDir } from './utils/runtimePaths.js'
const repoRootDir = getRepoRootDir()
dotenv.config({ path: path.join(repoRootDir, '.env.defaults'), override: false })

import cors from 'cors'
import { getAppsWebPublicDir, getTradingApiSchemaPath, getTradingApiSchemaFallbackPath } from './utils/runtimePaths.js'

// =============================================================================
// 2. 依赖与工具
// =============================================================================
import express from 'express'
import { createServer } from 'http'
import fs from 'fs'
import helmet from 'helmet'
import morgan from 'morgan'

import tradingApiRouter from './routes/tradingApi/index.js'
import { registerConnectRpcEndpoints } from './routes/connectrpc/index.js'
import { copyAssetsIfMissing } from './utils/copyAssets.js'
import { setupGracefulShutdown } from './utils/graceful.js'
import logger, { requestLogger, startupLogger } from './utils/logger.js'
import { bootstrapLocalDataSourceApi } from './graphql/services/localDataService.js'
import { generateQuote } from './services/quoteService.js'
import type { ClassicQuoteData, QuoteRequest } from './services/quoteService.types.js'
import type { Request, Response, NextFunction } from 'express'
import { convertNativeAddressesInRoute } from './utils/convertNativeAddressInRoute.js'
import { getCurrentTimestamp, formatInterval, formatTimestamp } from './services/time-helpers/index.js'
import { getBackendChainInfoFromChainId } from './types/chainInfo.types.js'
import { ALL_CHAIN_IDS, getNativeAddress } from './constants/chainAddresses.js'
import { normalizeChainIdFromRequest } from './routes/rpcProxy.js'
import { initializeRpcConfig } from './utils/rpc.js'
import { currencyFromChainAndAddress, isNativeCurrency } from './graphql/utils/currencyResolver.js'
import { AddressValidator } from './graphql/utils/validation.js'
import { parseSafe } from './types/scalars.js'

// =============================================================================
// 3. 路径与配置辅助
// =============================================================================
// 在本地/开发环境下，我们不强制加载自定义 CSP 配置文件，避免缺失 csp.json 时产生噪声日志。
// 如果你以后需要严格的 CSP，可以在此重新接入读取 backend/public/csp.json 的逻辑。

if (process.env.NODE_ENV === 'production') {
  // eslint-disable-next-line no-console
  console.log(
    `[PROD] Server starting | env=production port=${process.env.PORT || 4000} version=${
      process.env.npm_package_version || '1.0.0'
    } timestamp=${formatTimestamp(getCurrentTimestamp())} timestampFormatted=${formatInterval(getCurrentTimestamp())}`,
  )
}

// =============================================================================
// 4. 主流程
// =============================================================================
async function main() {
  // ---------------------------------------------------------------------------
  // 4.1 启动：资源复制、数据预加载、配置日志
  // ---------------------------------------------------------------------------
  copyAssetsIfMissing()

  const { stats: unifiedStats } = bootstrapLocalDataSourceApi()
  if (unifiedStats.fileExists && (unifiedStats.tokensCount > 0 || unifiedStats.poolsCount > 0 || unifiedStats.localTokensCount > 0)) {
    logger.info('Unified data source preloaded at startup', {
      resolvedPath: unifiedStats.resolvedPath,
      tokensCount: unifiedStats.tokensCount,
      poolsCount: unifiedStats.poolsCount,
      localTokensCount: unifiedStats.localTokensCount,
    })
  } else {
    logger.warn('Unified data source missing or empty at startup (first requests may show no route until fallback)', {
      resolvedPath: unifiedStats.resolvedPath,
      fileExists: unifiedStats.fileExists,
      tokensCount: unifiedStats.tokensCount,
      poolsCount: unifiedStats.poolsCount,
      localTokensCount: unifiedStats.localTokensCount,
    })
  }

  if (process.env.USE_LOCAL_ONLY === 'true') {
    logger.info('USE_LOCAL_ONLY=true: pool refresh and token info use local data only (no RPC). Quote requests will be fast.', { USE_LOCAL_ONLY: 'true' })
  }

  startupLogger()

  // RPC 配置状态日志（QuickNode/fallback、各链 RPC 是否可用）；不阻塞启动，getRpcUrl/getRpcProviderByChainId 仍按需解析
  try {
    initializeRpcConfig()
  } catch (error) {
    logger.warn('RPC config initialization failed (non-critical)', {
      error: error instanceof Error ? error.message : String(error),
    })
  }

  // ---------------------------------------------------------------------------
  // 4.2 应用创建与中间件（顺序：日志 → 安全 → 解析 → CORS）
  // ---------------------------------------------------------------------------
  const app = express()
  app.use(requestLogger)
  app.use(
    helmet({
      crossOriginOpenerPolicy: false, // 关闭 COOP，兼容 Coinbase Wallet SDK
    }),
  )
  if (process.env.NODE_ENV !== 'production') {
    app.use(morgan('dev'))
  }
  app.use(express.json())

  // CORS: allow web, mobile app origins, and localhost (MOB-3883: support mobile origin)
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
  ]
  const mobileOriginPattern = /^(uniswap|capacitor|ionic|exp):\/\/.*$/
  app.use(
    cors({
      origin: (origin, callback) => {
        if (!origin) return callback(null, true) // Allow requests with no Origin (e.g. mobile, same-origin)
        if (allowedOrigins.includes(origin)) return callback(null, true)
        if (mobileOriginPattern.test(origin)) return callback(null, true)
        if (origin.endsWith('.uniswap.org') || origin.endsWith('.uniswap.org/')) return callback(null, true)
        callback(null, false)
      },
      credentials: true,
    }),
  )

  // ---------------------------------------------------------------------------
  // 4.3 路由注册（顺序：具体路径优先，再挂通用 /api、/v1；避免被 catch-all 抢先）
  // ---------------------------------------------------------------------------
  // --- 核心业务 API ---
  // Trading API：报价由 quoteService.generateQuote 生成；当 configs 含 enableUniversalRouter 时返回 universalRouter(commands,inputs,deadline)；V3 单路径时返回 methodParameters(SwapRouter02 calldata)
  app.use('/api/trading', tradingApiRouter)
  logger.info('Trading API routes registered at /api/trading/v1/*')

  // GET /v2/trade/api.json：返回 Trading API OpenAPI schema，供 packages/uniswap 下载脚本使用（TRADING_API_SCHEMA_URL=http://localhost:4000/v2/trade/api.json）
  // 若 api.json 为空或非合法 OpenAPI，则回退到 api.schema.json，避免构建时报「下载内容无效」
  const tradingApiSchemaPath = getTradingApiSchemaPath()
  const tradingApiSchemaFallbackPath = getTradingApiSchemaFallbackPath()

  function isValidOpenApiSchema(filePath: string): boolean {
    if (!fs.existsSync(filePath)) return false
    try {
      const raw = fs.readFileSync(filePath, 'utf-8').trim()
      if (!raw) return false
      const obj = JSON.parse(raw)
      return Boolean(obj && (obj.openapi || obj.swagger))
    } catch {
      return false
    }
  }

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

  // Alias: support /api/v2/* by rewriting to /v2/*
  // Some frontends or proxies may prefix ConnectRPC paths with /api.
  // This middleware rewrites /api/v2/... → /v2/... so that existing handlers are reused.
  app.all('/api/v2/*', (req: Request, _res: Response, next: NextFunction) => {
    const originalUrl = req.originalUrl
    req.url = req.url.replace(/^\/api\/v2/, '/v2')
    logger.info('Rewriting /api/v2 request to /v2', {
      method: req.method,
      originalUrl,
      rewrittenUrl: req.url,
    })
    next()
  })

  app.use('/v2', (req, _res, next) => {
    logger.info('Incoming /v2 request', {
      method: req.method,
      url: req.url,
      originalUrl: req.originalUrl,
      path: req.path,
      baseUrl: req.baseUrl,
    })
    next()
  })

  // 注册所有自动生成的 ConnectRPC v2 端点
  // 这会注册所有端点，包括 ExploreStats, TokenRankings, ProtocolStats, ListPositions 等
  // 所有端点都通过 registerConnectRpcEndpoints 统一注册，避免重复和冲突
  // 未实现的端点会自动代理到生产环境
  try {
    await registerConnectRpcEndpoints(app)
    logger.info('All ConnectRPC v2 endpoints registered via registerConnectRpcEndpoints')
  } catch (error: unknown) {
    logger.error('Failed to register ConnectRPC v2 endpoints', {
      error: error instanceof Error ? error.message : String(error),
      stack: error instanceof Error ? error.stack : undefined,
    })
  }

  // 注册 Unified Routing API 路由（处理前端 apps/web/src/state/routing/slice.ts 的请求）
  // 前端发送的是 Unified Routing API 格式（包含 configs 字段），期望 URAQuoteResponse 格式
  app.post('/api/quote', async (req: Request, res: Response) => {
    const startTime = getCurrentTimestamp();
    logger.debug('POST /api/quote received (Unified Routing API)', {
      method: req.method,
      path: req.path,
      originalUrl: req.originalUrl,
      contentType: req.headers['content-type'],
      body: req.body ? Object.keys(req.body) : 'no body',
      bodyType: typeof req.body,
      bodyString: req.body ? JSON.stringify(req.body).substring(0, 500) : 'no body',
      hasConfigs: req.body && typeof req.body === 'object' && 'configs' in req.body,
    });

    try {
      let requestBody = req.body;

      // 如果 body 是字符串，尝试解析为 JSON（RFC 8259）
      if (typeof requestBody === 'string') {
        const parsed = parseSafe(requestBody);
        if (parsed === null) {
          logger.warn('Failed to parse request body as JSON', {
            body: requestBody ? requestBody.substring(0, 500) : 'null',
          });
          return res.status(400).json({
            errorCode: 'RequestValidationError',
            detail: 'Invalid JSON in request body',
          });
        }
        requestBody = parsed as unknown as QuoteRequest;
      }

      if (!requestBody) {
        logger.warn('Request body is empty');
        return res.status(400).json({
          errorCode: 'RequestValidationError',
          detail: 'Request body is required',
        });
      }

      // 检查是否是 Unified Routing API 格式（包含 configs 字段）
      const isUnifiedRoutingAPI = requestBody && typeof requestBody === 'object' && 'configs' in requestBody;

      if (!isUnifiedRoutingAPI) {
        logger.warn('Request missing configs field', {
          requestKeys: requestBody ? Object.keys(requestBody) : [],
          hasConfigs: requestBody && 'configs' in requestBody,
          requestBodyType: typeof requestBody,
          requestBodyPreview: requestBody ? JSON.stringify(requestBody).substring(0, 500) : 'null',
        });
        return res.status(400).json({
          errorCode: 'RequestValidationError',
          detail: 'Unified Routing API request must include "configs" field',
          receivedKeys: requestBody ? Object.keys(requestBody) : [],
        });
      }

      // 验证 configs 是数组且不为空
      if (!Array.isArray(requestBody.configs) || requestBody.configs.length === 0) {
        logger.warn('Request configs is not a valid array', {
          configsType: typeof requestBody.configs,
          configsIsArray: Array.isArray(requestBody.configs),
          configsLength: Array.isArray(requestBody.configs) ? requestBody.configs.length : 'N/A',
        });
        return res.status(400).json({
          errorCode: 'RequestValidationError',
          detail: 'Unified Routing API request "configs" must be a non-empty array',
        });
      }

      // 实现 Unified Routing API quote 逻辑
      // 验证必需字段
      if (!requestBody.tokenIn || !requestBody.tokenOut || !requestBody.amount || !requestBody.type) {
        return res.status(400).json({
          errorCode: 'RequestValidationError',
          detail: 'Missing required fields: tokenIn, tokenOut, amount, type',
        });
      }

      // 提前校验 chainId，避免对不支持的链执行 RPC/池子查询并产生大量日志与 500
      // 与前端/RPC 约定一致：空串/未传 视为 Mainnet(1)，见 packages/uniswap chainInfo getQuicknodeChainId(Mainnet)=>''
      const tokenInChainId = normalizeChainIdFromRequest(requestBody.tokenInChainId)
      const tokenOutChainId = normalizeChainIdFromRequest(requestBody.tokenOutChainId)
      const supportedChainIds = [...ALL_CHAIN_IDS].map((id) => Number(id))
      const tokenInChainInfo = getBackendChainInfoFromChainId(tokenInChainId)
      const tokenOutChainInfo = getBackendChainInfoFromChainId(tokenOutChainId)
      if (!tokenInChainInfo?.chain) {
        logger.warn('Unified Routing API: Unsupported tokenInChainId', { tokenInChainId, supportedChainIds })
        return res.status(400).json({
          errorCode: 'RequestValidationError',
          detail: `Unsupported chain ID: ${tokenInChainId}. Supported chain IDs: ${supportedChainIds.join(', ')}`,
          supportedChainIds,
        })
      }
      if (!tokenOutChainInfo?.chain) {
        logger.warn('Unified Routing API: Unsupported tokenOutChainId', { tokenOutChainId, supportedChainIds })
        return res.status(400).json({
          errorCode: 'RequestValidationError',
          detail: `Unsupported chain ID: ${tokenOutChainId}. Supported chain IDs: ${supportedChainIds.join(', ')}`,
          supportedChainIds,
        })
      }

      // ✅ 尽早规范化 tokenIn/tokenOut：先解析为 Currency，再按 isNativeCurrency 精准分支；原生用链专属身份（与 chainInfo.nativeCurrency 一致），不做 0x0000 占位
      // 请求体已有 tokenInChainId/tokenOutChainId，可精准解析为「哪种原生」（Ethereum ETH、Arbitrum ETH、AVAX 等），查池/缓存/日志均用 getNativeAddress(chain)
      const tokenInChain = tokenInChainInfo.chain
      const tokenOutChain = tokenOutChainInfo.chain
      const rawTokenIn = String(requestBody.tokenIn || '').trim().toLowerCase()
      const rawTokenOut = String(requestBody.tokenOut || '').trim().toLowerCase()
      const currencyIn = currencyFromChainAndAddress(tokenInChain, rawTokenIn || undefined)
      const currencyOut = currencyFromChainAndAddress(tokenOutChain, rawTokenOut || undefined)
      // ✅ 空串视为原生（与 fragments 约定一致），避免 tokenIn: "   " 时漏判
      const isTokenInNative =
        !rawTokenIn ||
        ((currencyIn !== null && isNativeCurrency(currencyIn)) ||
          AddressValidator.isNativePlaceholder(rawTokenIn) ||
          AddressValidator.isNativeAssetSymbol(rawTokenIn))
      const isTokenOutNative =
        !rawTokenOut ||
        ((currencyOut !== null && isNativeCurrency(currencyOut)) ||
          AddressValidator.isNativePlaceholder(rawTokenOut) ||
          AddressValidator.isNativeAssetSymbol(rawTokenOut))
      const tokenIn = isTokenInNative ? getNativeAddress(tokenInChain) : requestBody.tokenIn
      const tokenOut = isTokenOutNative ? getNativeAddress(tokenOutChain) : requestBody.tokenOut

      // ✅ 与 chain 一致：地址解析不到时尽早 400，避免无效请求进入下游
      if (rawTokenIn && !isTokenInNative && currencyIn === null) {
        logger.warn('Unified Routing API: tokenIn could not be resolved', {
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
        logger.warn('Unified Routing API: tokenOut could not be resolved', {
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
      const universalRouterVersion: '1.2' | '2.0' = rawVersion === '1.2' || rawVersion === '2.0' ? rawVersion : '2.0'
      const uraResponse = await generateQuote(
        {
          tokenIn,
          tokenInChainId,
          tokenOut,
          tokenOutChainId,
          amount: requestBody.amount,
          type: requestBody.type,
          intent: requestBody.intent || 'Quote',
          configs: requestBody.configs,
        },
        { universalRouterVersion }
      );

      const duration = getCurrentTimestamp() - startTime;
      // 类型守卫：只有 ClassicQuoteData 有 route 和 quote 属性
      const isClassicQuote = uraResponse.routing === 'CLASSIC' && 'route' in uraResponse.quote;
      const classicQuote = isClassicQuote ? (uraResponse.quote as ClassicQuoteData) : null;

      logger.info(`Unified Routing API quote completed in ${duration}ms`, {
        requestId: uraResponse.quote.requestId,
        routing: uraResponse.routing,
        routeLength: classicQuote ? classicQuote.route.length : 0,
        quote: classicQuote ? classicQuote.quote : 'N/A (off-chain order)',
        hasValidQuote: classicQuote ? classicQuote.quote !== '0' : true,
        hasRoute: classicQuote ? classicQuote.route.length > 0 : false,
      });

      // ✅ 验证响应是否有效
      // Validate if response is valid
      // 注意：前端 transformQuoteToTrade 会检查 routes.length === 0，返回 QuoteState.NOT_FOUND
      // 但为了更好的错误处理，我们仍然返回响应，让前端处理空路由的情况
      // Note: Frontend transformQuoteToTrade will check routes.length === 0 and return QuoteState.NOT_FOUND
      // But for better error handling, we still return the response and let the frontend handle empty routes
      if (isClassicQuote && classicQuote && classicQuote.quote === '0' && classicQuote.route.length === 0) {
        logger.warn('Unified Routing API: No route found for this token pair, returning empty quote (frontend will show NOT_FOUND)', {
          requestId: uraResponse.quote.requestId,
          tokenIn: requestBody.tokenIn,
          tokenOut: requestBody.tokenOut,
          tokenInChainId: requestBody.tokenInChainId,
          quote: classicQuote.quote,
          routeLength: classicQuote.route.length,
        });
        // Response is still returned; frontend treats empty route as QuoteState.NOT_FOUND.
      }

      // ✅ 响应里 route 中原生代币统一为该链原生占位（DEFAULT_NATIVE_ADDRESS 等）与 symbol/decimals，与请求语义一致
      if (isClassicQuote && classicQuote && Array.isArray(classicQuote.route) && classicQuote.route.length > 0) {
        ;(uraResponse.quote as ClassicQuoteData).route = convertNativeAddressesInRoute(
          classicQuote.route,
          tokenInChainId
        ) as unknown as ClassicQuoteData['route']
        // 调试：限额页「1 ETH = X USDC」来自 route 的 tokenOut.decimals；若为 0 会显示 306591000，应为 6（USDC）
        const firstPath = (uraResponse.quote as ClassicQuoteData).route[0]
        if (firstPath?.length) {
          const lastHop = firstPath[firstPath.length - 1]
          const outDecimals = lastHop?.tokenOut?.decimals
          logger.info('POST /api/quote', 'Response route tokenOut.decimals (for limit page marketPrice)', {
            tokenOutDecimals: outDecimals,
            tokenOutSymbol: lastHop?.tokenOut?.symbol,
          })
        }
      }

      res.status(200).json(uraResponse);
    } catch (error: unknown) {
      const duration = getCurrentTimestamp() - startTime;
      logger.error('Error in Unified Routing API quote', {
        duration,
        durationFormatted: formatInterval(duration),
        error: error instanceof Error ? error.message : String(error),
        stack: error instanceof Error ? error.stack : undefined,
      });

      // 不返回 500，改为返回 200 + 符合 URAQuoteResponse 的「无路由」响应，前端可解析为 NO_ROUTE_FOUND 而非 INVALID
      const body = req.body as { amount?: string } | undefined
      const amount = body && typeof body === 'object' && typeof body.amount === 'string' ? body.amount : '0'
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
      };
      const fallbackResponse = {
        routing: 'CLASSIC' as const,
        quote: noRouteQuote,
        allQuotes: [] as Array<{ routing: string; quote: ClassicQuoteData; allQuotes: unknown[] }>,
      };
      return res.status(200).json(fallbackResponse);
    }
  });
  logger.info('Unified Routing API route registered at /api/quote')

  const rpcProxyRouter = (await import('./routes/rpcProxy.js')).default
  app.post('/api/rpc', rpcProxyRouter())
  logger.info('RPC proxy registered at POST /api/rpc?chainId=<chainId>')

  const listsRouter = (await import('./routes/lists.js')).default
  app.use('/api/lists', listsRouter)
  logger.info('Lists API registered at GET /api/lists/default, POST/GET /api/lists/build')

  const contractMetadataRouter = (await import('./routes/contractMetadata.js')).default
  app.use('/api/contract-metadata', contractMetadataRouter)
  logger.info('Contract metadata API registered at GET /api/contract-metadata')

  // --- functions（对齐 apps/web/functions，须在 /api 代理之前）---
  try {
    const functionsRouter = (await import('./routes/functions/index.js')).default
    app.use(functionsRouter)
    logger.info('functions (对齐 apps/web/functions) registered: GET /api/meta, [[index]], explore/tokens, explore/pools, tokens, positions, api/image')
  } catch (error) {
    logger.error('Failed to register functions routes:', error)
  }

  // --- 代理与扩展 API（/api/xxx 具体路径）---
  try {
    const imageProxyRouter = (await import('./routes/imageProxy.js')).default
    app.use('/api', imageProxyRouter)
    logger.info('Image proxy routes registered at /api/image-proxy, /api/token-logo')
  } catch (error) {
    logger.error('Failed to register image proxy routes:', error)
  }

  try {
    const {
      createCloudflareGatewayProxy,
      unitagsProxy,
      scantasticProxy,
      metricsProxy,
      gatingProxy,
      walletConnectPulseProxy,
    } = await import('./routes/cloudflareGatewayProxy.js')

    // 注册特定服务的代理（优先级高于通用代理）
    app.use('/api/unitags', unitagsProxy)
    logger.info('Unitags API proxy registered at /api/unitags')

    app.use('/api/scantastic', scantasticProxy)
    logger.info('Scantastic API proxy registered at /api/scantastic')

    const forRouter = (await import('./routes/for/index.js')).default
    app.use('/api/for', forRouter)
    logger.info('FOR API router registered at /api/for (local when useLocal, else proxy)')

    app.use('/api/metrics', metricsProxy)
    logger.info('Metrics API proxy registered at /api/metrics')

    app.use('/api/gating', gatingProxy)
    logger.info('Gating API proxy registered at /api/gating')

    // 注册 WalletConnect Pulse Analytics 代理
    // 解决前端 WalletConnect analytics 连接失败问题
    app.use('/api/walletconnect-pulse', walletConnectPulseProxy)
    logger.info('WalletConnect Pulse Analytics proxy registered at /api/walletconnect-pulse')

    // 注册通用 Cloudflare Gateway 代理（处理所有其他服务）
    app.use('/api', createCloudflareGatewayProxy())
    logger.info('Generic Cloudflare Gateway proxy registered for all /api/* services')
  } catch (error) {
    logger.error('Failed to register Cloudflare Gateway proxy routes:', error)
  }

  // --- /v1 路由 ---
  try {
    const { getApolloMiddleware } = await import('./graphql/server.js')
    const apolloMiddleware = await getApolloMiddleware()
    app.use('/v1/graphql', apolloMiddleware)
    logger.info('GraphQL API registered at /v1/graphql')
  } catch (error) {
    logger.error('Failed to register GraphQL API:', error)
  }

  try {
    const statsigRouter = (await import('./routes/statsig.js')).default
    app.use('/v1/statsig-proxy', statsigRouter)
    logger.info('Statsig Local Implementation API registered at /v1/statsig-proxy')
  } catch (error) {
    logger.error('Failed to register Statsig routes:', error)
  }

  try {
    const amplitudeProxyRouter = (await import('./routes/amplitudeProxy.js')).default
    app.use('/v1/amplitude-proxy', amplitudeProxyRouter)
    logger.info('Amplitude proxy (local noop) registered at /v1/amplitude-proxy')
  } catch (error) {
    logger.error('Failed to register Amplitude proxy routes:', error)
  }

  try {
    const trmRouter = (await import('./routes/trm.js')).default
    app.use('/', trmRouter)
    logger.info('TRM Screen API route registered at /v1/screen')
  } catch (error) {
    logger.error('Failed to register TRM routes:', error)
  }

  app.get(['/health', '/healthz'], (_req, res) => res.json({ ok: true }))

  // /web/ 静态资源：token-logos、raw.githubusercontent.com 等（与 apps/web/public/web 一致）
  const webPublicPath = path.join(getAppsWebPublicDir(), 'web')
  if (fs.existsSync(webPublicPath)) {
    app.use('/web', express.static(webPublicPath))
    logger.info('Static /web/ registered from apps/web/public/web')
  }

  // ---------------------------------------------------------------------------
  // 4.4 404 与 SPA 兜底（/api 未匹配 → 404；非 API 且生产 → index.html）
  // ---------------------------------------------------------------------------
  app.use('/api', (req, res, next) => {
    // 排除已注册的路由
    // 这些路由都有专门的处理器或代理
    const registeredPaths = [
      '/trading',      // Trading API (复杂业务逻辑)
      '/quote',        // Unified Routing API (业务逻辑)
      '/proxy',        // Generic proxy
      '/image-proxy',  // Image proxy (复杂业务逻辑：本地文件、缓存、IPFS)
      '/image',        // Token/Pool OG 图 (本地 api/image 路由，TokenWeb + V3Pool+V2Pair)
      '/meta',         // GET /api/meta?url=...（functionsRouter，由 metaApi 处理）
      '/unitags',      // Unitags API (通过 Cloudflare Gateway 代理)
      '/scantastic',   // Scantastic API (通过 Cloudflare Gateway 代理)
      '/for',          // FOR API (通过 Cloudflare Gateway 代理)
      '/metrics',      // Metrics API (通过 Cloudflare Gateway 代理)
      '/gating',       // Gating API (通过 Cloudflare Gateway 代理)
      '/walletconnect-pulse', // WalletConnect Pulse Analytics (通过 Cloudflare Gateway 代理)
    ]

    const isRegistered = registeredPaths.some(path => req.path.startsWith(path))
    if (isRegistered) {
      return next() // 继续匹配其他路由
    }

    // 如果请求已经匹配到其他路由（包括通用代理），不会到达这里
    // 这里只处理真正的 404 情况（服务不存在或代理失败）
    res.status(404).json({ success: false, error: 'API route not found', path: req.originalUrl })
  })

  if (process.env.NODE_ENV === 'production') {
    const webBuildPath = path.join(repoRootDir, 'apps', 'web', 'build')
  app.get('*', (req, res) => {
      const originalUrl = req.originalUrl || req.url || ''
      // 双重检查，确保不会拦截 API 请求和静态资源路径
      if (!originalUrl.startsWith('/api/') &&
          !originalUrl.startsWith('/v1/') &&
          !originalUrl.startsWith('/v2/') &&
          !originalUrl.startsWith('/web/') &&
          !req.path.startsWith('/api/') &&
          !req.path.startsWith('/v1/') &&
          !req.path.startsWith('/v2/') &&
          !req.path.startsWith('/web/')) {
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
          error: 'In development mode, use the frontend at http://localhost:3000 (backend is data source only)',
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

  // ---------------------------------------------------------------------------
  // 4.5 后台初始化与 HTTP 服务（Redis、WebSocket、监听、RPC、缓存预热、优雅关闭）
  // ---------------------------------------------------------------------------
  // DISABLE_CACHE=true 时不初始化 Redis、不占用缓存内存/磁盘（C 盘空间不足时可开启）
  if (process.env.DISABLE_CACHE === 'true') {
    logger.info('DISABLE_CACHE=true: Redis init and in-memory cache disabled (no cache storage)')
  } else {
    void (async () => {
      try {
        const redisModule = await import('./graphql/utils/redis.js')

        if (!redisModule || !redisModule.initializeRedis) {
          logger.warn('[Redis] Redis module loaded but initializeRedis function not found', {
            exports: Object.keys(redisModule || {}),
            note: 'System will automatically fallback to in-memory cache.',
          })
          return
        }

        try {
          const result = await redisModule.initializeRedis()
          if (result.success) {
            logger.info(`[Redis] ${result.message}`)
          } else {
            logger.warn(`[Redis] ${result.message} - will use memory cache as fallback`)
            // Provide diagnostic suggestions
            if (result.message.includes('configuration')) {
              logger.info('[Redis] Tip: Set REDIS_HOST and REDIS_PORT environment variables to enable Redis')
            } else if (result.message.includes('timeout') || result.message.includes('connection')) {
              logger.info('[Redis] Tip: Check if Redis server is running: redis-cli ping')
            }
          }
        } catch (error) {
          logger.warn('[Redis] Failed to initialize Redis (non-critical)', {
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
        logger.warn('[Redis] Failed to load Redis module (non-critical)', {
          error: errorMessage,
          stack: errorStack,
          errorName: error instanceof Error ? error.name : typeof error,
          note: 'System will automatically fallback to in-memory cache.',
          suggestion: 'This is a Node.js module load failure (not Redis server). Check: 1) "yarn add ioredis" in backend, 2) imports in graphql/utils/redis.ts.',
        })
        if (errorMessage) logger.warn('[Redis] Load error detail: ' + errorMessage)
        if (errorStack) logger.warn('[Redis] Stack: ' + errorStack)
      }
    })()
  }

  const httpServer = createServer(app)

  let wsServerCleanup: (() => Promise<void>) | null = null
  try {
    const { getGraphQLSchema } = await import('./graphql/server.js')
    const { createGraphQLWebSocketServer } = await import('./graphql/websocketServer.js')
    const schema = getGraphQLSchema()
    wsServerCleanup = createGraphQLWebSocketServer(httpServer, schema)
  } catch (error) {
    logger.warn('GraphQL WebSocket server init failed (subscriptions will use HTTP fallback)', {
      error: error instanceof Error ? error.message : String(error),
    })
  }

  // Start server：默认监听 0.0.0.0 确保本机 127.0.0.1/localhost 及同网段请求可达；可用 HOST=127.0.0.1 仅限本机
  const port = Number(process.env.PORT) || 4000
  const host = process.env.HOST ?? '0.0.0.0'
  httpServer.listen(port, host, () => {
    logger.info(`Server listening on http://${host}:${port}`)
  })

  // 可通过 SKIP_CACHE_WARMUP=true 或 DISABLE_CACHE=true 跳过启动时缓存预热（节省 C 盘空间时可开 DISABLE_CACHE）
  if (process.env.SKIP_CACHE_WARMUP === 'true' || process.env.DISABLE_CACHE === 'true') {
    if (process.env.DISABLE_CACHE === 'true') {
      logger.info('DISABLE_CACHE=true: cache warmup and ExploreStats cron skipped')
    } else {
      logger.info('SKIP_CACHE_WARMUP=true: cache warmup and ExploreStats cron skipped')
    }
  } else {
    import('./graphql/utils/cacheWarmup.js')
      .then(({ warmupOnStartup, startExploreStatsWarmupCron }) => {
        void warmupOnStartup()
        startExploreStatsWarmupCron()
      })
      .catch((error) => {
        logger.warn('Cache warmup failed (non-critical)', {
          error: error instanceof Error ? error.message : String(error),
          stack: error instanceof Error ? error.stack : undefined,
          errorName: error instanceof Error ? error.name : typeof error,
          note: 'This may be due to module import failure. Server will continue to work normally. Cache will be populated on-demand.',
        })
      })
  }

  setupGracefulShutdown(async () => {
    logger.info('Shutting down server gracefully...')
    if (wsServerCleanup) {
      try {
        await wsServerCleanup()
      } catch (error) {
        logger.warn('Error stopping GraphQL WebSocket server:', error)
      }
    }
    try {
      const { stopApolloServer } = await import('./graphql/server.js')
      await stopApolloServer()
    } catch (error) {
      logger.warn('Error stopping Apollo Server:', error)
    }
    httpServer.close()
    logger.info('Graceful shutdown completed')
  })
}

main().catch((err) => {
  logger.error('Fatal error during startup', err)
  process.exit(1)
})
