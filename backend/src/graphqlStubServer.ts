/**
 * 本地 Swap 栈轻量 HTTP 服务（graphql-stub）：GraphQL + Trading API + JSON-RPC。
 *
 * - `BACKEND_GRAPHQL_PATH`（默认 `/v1/graphql`）HTTP + graphql-ws（与完整后端同源 schema）。
 * - `POST /api/trading/v1/*`：与 `index.ts` 相同 `routes/tradingApi`（含 `/v1/quote`、`/v1/indicative_quote`、
 *   `/v1/check_approval`、`/v1/swap_7702`、`/v1/swappable_tokens` 等 Swap 路径）。
 * - `POST /api/rpc?chainId=<id>`：`routes/rpcProxy` + `REACT_APP_LOCAL_ANVIL_FORK` → 本机 Anvil。
 * - 开发态：`/v1/statsig-proxy`、`/v1/amplitude-proxy`（CRA setupProxy）。
 * - 不注册 ConnectRPC `/v2`、Unified Routing `/api/quote`、TypeORM、静态 `/web` 等。
 *
 * 启动：
 *   yarn workspace backend dev:graphql-stub
 *   yarn workspace backend dev:graphql-stub:anvil
 *   yarn dev:anvil-stack   # 编排 Anvil + 本 stub + CRA
 *
 * ConnectRPC Explore / Permit2 等仍用 `dev:simple` 或 `dev:anvil-stack --full-backend`。
 *
 * 环境：`.env.defaults` + `backend/.env`（`config/loadEnvWithTier`）。
 */

import './config/loadEnvWithTier.js'

import cors from 'cors'
import express, { type NextFunction, type Request, type Response } from 'express'
import type { GraphQLSchema } from 'graphql'
import helmet from 'helmet'
import { createServer } from 'http'
import morgan from 'morgan'

import { getBackendGraphQLHttpPath } from './graphql/graphqlHttpPath.js'
import { bootstrapLocalDataSourceApi } from './graphql/services/localDataService.js'
import rpcProxyRouter from './routes/rpcProxy.js'
import tradingApiRouter from './routes/tradingApi/index.js'
import { getLanHttpBackendBases } from './utils/devNetworkAccess.js'
import { attachHttpListenErrorHandler } from './utils/httpServerListen.js'
import { getLogger } from './utils/logger.js'
import { initializeRpcConfig } from './utils/rpc.js'

function applyGraphqlStubEnvDefaults(): void {
  if (process.env.DISABLE_CACHE !== 'true') {
    process.env.DISABLE_CACHE = 'true'
  }
  if (process.env.SKIP_CACHE_WARMUP !== 'true') {
    process.env.SKIP_CACHE_WARMUP = 'true'
  }
}

async function registerDevParityRoutes(app: express.Express): Promise<void> {
  try {
    const statsigRouter = (await import('./routes/statsig.js')).default
    app.use('/v1/statsig-proxy', statsigRouter)
    getLogger().info('[graphql-stub] Statsig local proxy at /v1/statsig-proxy')
  } catch (e) {
    getLogger().warn('[graphql-stub] Statsig proxy not mounted', {
      error: e instanceof Error ? e.message : String(e),
    })
  }

  try {
    const amplitudeProxyRouter = (await import('./routes/amplitudeProxy.js')).default
    app.use('/v1/amplitude-proxy', amplitudeProxyRouter)
    getLogger().info('[graphql-stub] Amplitude noop proxy at /v1/amplitude-proxy')
  } catch (e) {
    getLogger().warn('[graphql-stub] Amplitude proxy not mounted', {
      error: e instanceof Error ? e.message : String(e),
    })
  }
}

async function main(): Promise<void> {
  applyGraphqlStubEnvDefaults()

  const { ensureAppDataSource } = await import('./ormconfig.js')
  await ensureAppDataSource()

  const { stats: unifiedStats } = bootstrapLocalDataSourceApi()
  if (unifiedStats.fileExists && (unifiedStats.poolsCount > 0 || unifiedStats.tokensCount > 0)) {
    getLogger().info('[graphql-stub] unified data source preloaded', {
      resolvedPath: unifiedStats.resolvedPath,
      tokensCount: unifiedStats.tokensCount,
      poolsCount: unifiedStats.poolsCount,
      localTokensCount: unifiedStats.localTokensCount,
    })
  } else {
    getLogger().warn(
      '[graphql-stub] unified data source missing or empty — GraphQL may return sparse data',
      {
        resolvedPath: unifiedStats.resolvedPath,
        fileExists: unifiedStats.fileExists,
      },
    )
  }

  try {
    initializeRpcConfig()
  } catch (e) {
    getLogger().warn('[graphql-stub] RPC config init failed (non-fatal)', {
      error: e instanceof Error ? e.message : String(e),
    })
  }

  const app = express()
  app.use(
    helmet({
      crossOriginOpenerPolicy: false,
    }),
  )
  if (process.env.NODE_ENV !== 'production') {
    app.use(morgan('dev'))
  }
  app.use(
    cors({
      origin: true,
      credentials: true,
    }),
  )
  app.use(express.json({ limit: '2mb' }))

  const graphqlHttpPath = getBackendGraphQLHttpPath()

  app.get(['/health', '/healthz'], (_req, res) => {
    res.json({ ok: true, service: 'graphql-stub' })
  })

  app.get('/', (_req, res) => {
    res.json({
      service: 'backend-graphql-stub',
      endpoints: [
        'GET /health',
        `POST ${graphqlHttpPath}`,
        `WebSocket ${graphqlHttpPath} (graphql-ws)`,
        'POST /api/trading/v1/quote',
        'POST /api/trading/v1/check_approval',
        'POST /api/trading/v1/swap_7702',
        'GET /api/trading/v1/swappable_tokens',
        'POST /api/rpc?chainId=<id>',
        'ALL /v1/statsig-proxy/*',
        'POST /v1/amplitude-proxy/',
        'GET /api/lists/*',
        'GET /api/unitags/*',
        'POST /api/v1/screen',
      ],
      docs: 'Swap-local stack. Full backend: dev:simple or dev:anvil-stack --full-backend (ConnectRPC, etc.).',
    })
  })

  let graphQLSubscriptionSchema: GraphQLSchema | null = null
  try {
    const { getApolloMiddleware, getGraphQLSchema } = await import('./graphql/server.js')
    const apolloMiddleware = await getApolloMiddleware()
    app.use(graphqlHttpPath, apolloMiddleware)
    graphQLSubscriptionSchema = getGraphQLSchema()
    getLogger().info(`[graphql-stub] GraphQL HTTP at ${graphqlHttpPath}`)
  } catch (e) {
    getLogger().error('[graphql-stub] GraphQL registration failed', {
      error: e instanceof Error ? e.message : String(e),
    })
    process.exit(1)
  }

  app.post('/api/rpc', rpcProxyRouter())

  app.use('/api/trading', tradingApiRouter)
  getLogger().info(
    '[graphql-stub] Trading API at /api/trading/v1/* (quote, swap_7702, …)',
  )

  await registerDevParityRoutes(app)

  try {
    const { registerGraphqlStubDevParityRoutes } = await import('./graphqlStubDevParityRoutes.js')
    await registerGraphqlStubDevParityRoutes(app)
  } catch (e) {
    getLogger().warn('[graphql-stub] Dev parity routes (lists/unitags/TRM) not mounted', {
      error: e instanceof Error ? e.message : String(e),
    })
  }

  const port = Number.parseInt(String(process.env.BACKEND_PORT ?? '4000'), 10) || 4000
  const host = process.env.HOST ?? '0.0.0.0'

  try {
    const { setBackendE2eProcessIdentity } = await import('./e2e/backendProcessE2eTrace.js')
    setBackendE2eProcessIdentity({ role: 'graphql-stub', listenPort: port })
    if (process.env.PLAYWRIGHT_E2E === '1' || process.env.IS_E2E_TEST === 'true') {
      const { recordE2eBackendTrace } = await import('utilities/src/e2e/recordBackendIssue.js')
      const { registerE2eBackendDiaryWriter } = await import(
        'utilities/src/e2e/recordPagesFunctionsE2eTrace.js'
      )
      registerE2eBackendDiaryWriter(recordE2eBackendTrace)
    }
  } catch (e) {
    getLogger().warn('[graphql-stub] E2E process identity registration failed (non-critical)', {
      error: e instanceof Error ? e.message : String(e),
    })
  }

  if (process.env.NODE_ENV !== 'production') {
    app.get('/v1/server-meta', (_req, res) => {
      const lan = getLanHttpBackendBases(port)
      res.json({
        service: 'backend-graphql-stub',
        listen: { host, port },
        web: {
          note: 'CRA: GraphQL + /api/trading + /api/rpc + statsig/amplitude. ConnectRPC /v2: use dev:simple or --full-backend.',
        },
        walletAndReactNative: {
          suggestedBackendBaseUrls: lan,
          statsigProxyAbsoluteExamples: lan.map((b) => `${b}/v1/statsig-proxy`),
        },
      })
    })
  }

  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    const msg = err instanceof Error ? err.message : String(err)
    getLogger().error('[graphql-stub] unhandled error', { error: msg })
    if (!res.headersSent) {
      res.status(500).json({ errorCode: 'INTERNAL', detail: msg })
    }
  })

  const httpServer = createServer(app)
  let wsServerCleanup: (() => Promise<void>) | null = null

  if (graphQLSubscriptionSchema) {
    try {
      const { createGraphQLWebSocketServer } = await import('./graphql/websocketServer.js')
      wsServerCleanup = createGraphQLWebSocketServer(httpServer, graphQLSubscriptionSchema)
      getLogger().info(`[graphql-stub] GraphQL WebSocket at ${graphqlHttpPath} (before listen)`)
    } catch (e) {
      getLogger().warn(
        '[graphql-stub] GraphQL WebSocket init failed (HTTP GraphQL still available)',
        {
          error: e instanceof Error ? e.message : String(e),
        },
      )
    }
  }

  const shutdown = async (signal: string): Promise<void> => {
    getLogger().info(`[graphql-stub] ${signal}, shutting down…`)
    try {
      if (wsServerCleanup) {
        await wsServerCleanup()
      }
      const { stopApolloServer } = await import('./graphql/server.js')
      await stopApolloServer()
    } catch (e) {
      getLogger().warn('[graphql-stub] shutdown cleanup error', {
        error: e instanceof Error ? e.message : String(e),
      })
    }
    httpServer.close(() => {
      process.exit(0)
    })
    setTimeout(() => process.exit(1), 5000).unref()
  }

  process.once('SIGINT', () => {
    void shutdown('SIGINT')
  })
  process.once('SIGTERM', () => {
    void shutdown('SIGTERM')
  })

  attachHttpListenErrorHandler(httpServer, { port, host, serviceLabel: 'graphql-stub' })
  httpServer.listen(port, host, () => {
    getLogger().info(
      `[graphql-stub] listening on http://${host}:${port} (${graphqlHttpPath} + /api/trading + POST /api/rpc; no Postgres). Anvil: REACT_APP_LOCAL_ANVIL_FORK=true`,
    )
    if (process.env.NODE_ENV !== 'production') {
      getLogger().info(`[graphql-stub] Dev: GET http://127.0.0.1:${port}/v1/server-meta`)
    }

    import('./services/tradingApiWarmupOnStartup.js')
      .then(({ warmupTradingApiOnStartup }) => warmupTradingApiOnStartup())
      .catch((e) => {
        const isE2e = process.env.PLAYWRIGHT_E2E === '1' || process.env.IS_E2E_TEST === 'true'
        if (isE2e) {
          getLogger().error('[graphql-stub] Trading API startup warmup failed (E2E fatal)', {
            error: e instanceof Error ? e.message : String(e),
          })
          process.exit(1)
        }
        getLogger().warn('[graphql-stub] Trading API startup warmup failed (non-critical)', {
          error: e instanceof Error ? e.message : String(e),
        })
      })
  })
}

main().catch((e) => {
  // eslint-disable-next-line no-console
  console.error('[graphql-stub] fatal', e)
  process.exit(1)
})
