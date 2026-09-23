/**
 * Classic GET /api/quote 专用轻量 HTTP 服务（stub）。
 *
 * - 不注册 GraphQL、ConnectRPC、Trading API、静态资源等完整 index 路由。
 * - 不加载 `ormconfig` / TypeORM：本文件及所 import 链应避免引用 `../ormconfig.js`（与 stats/permit2 等路由无关）。
 * - 适合：不接 Postgres、只验「链上/本地池 + generateQuote」或跑 routing-api E2E 的 GET 询价。
 *
 * 启动（自 backend 目录）：
 *   yarn dev:quote-stub
 *
 * 环境：与完整后端相同（根目录 `.env.defaults` + `backend/.env`）。默认强制 `DISABLE_CACHE=true`，避免拉 Redis。
 * routing-api：`UNISWAP_ROUTING_API=http://127.0.0.1:<BACKEND_PORT>/api/`（须带尾斜杠，与 `quote` 拼接）。
 *
 * 不包含：POST /api/quote（Unified JSON）、/v1/graphql 等；需要时请用 `yarn dev:simple` / `yarn dev:lean`。
 */

import './config/loadEnvWithTier.js'

import cors from 'cors'
import express, { type NextFunction, type Request, type Response } from 'express'
import helmet from 'helmet'
import { createServer } from 'http'
import morgan from 'morgan'

import { bootstrapLocalDataSourceApi } from './graphql/services/localDataService.js'
import { handleRoutingApiClassicGetQuote } from './routes/routingApiClassicGetQuote.js'
import { attachHttpListenErrorHandler } from './utils/httpServerListen.js'
import { getLogger } from './utils/logger.js'
import { initializeRpcConfig } from './utils/rpc.js'

function applyQuoteStubEnvDefaults(): void {
  if (process.env.DISABLE_CACHE !== 'true') {
    process.env.DISABLE_CACHE = 'true'
  }
}

async function main(): Promise<void> {
  applyQuoteStubEnvDefaults()

  const { stats: unifiedStats } = bootstrapLocalDataSourceApi()
  if (unifiedStats.fileExists && (unifiedStats.poolsCount > 0 || unifiedStats.tokensCount > 0)) {
    getLogger().info('[quote-stub] unified data source preloaded', {
      resolvedPath: unifiedStats.resolvedPath,
      tokensCount: unifiedStats.tokensCount,
      poolsCount: unifiedStats.poolsCount,
      localTokensCount: unifiedStats.localTokensCount,
    })
  } else {
    getLogger().warn(
      '[quote-stub] unified data source missing or empty — quotes may fail until data exists',
      {
        resolvedPath: unifiedStats.resolvedPath,
        fileExists: unifiedStats.fileExists,
      },
    )
  }

  try {
    initializeRpcConfig()
  } catch (e) {
    getLogger().warn('[quote-stub] RPC config init failed (non-fatal)', {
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

  app.get(['/health', '/healthz'], (_req, res) => {
    res.json({ ok: true, service: 'quote-stub' })
  })

  app.get('/', (_req, res) => {
    res.json({
      service: 'backend-quote-stub',
      endpoints: ['GET /health', 'GET /api/quote'],
      docs: 'Classic query string; same shape as packages/routing-api E2E (GET .../api/quote?tokenInAddress=...).',
    })
  })

  app.get('/api/quote', (req: Request, res: Response, next: NextFunction) => {
    void handleRoutingApiClassicGetQuote(req, res).catch(next)
  })

  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    const msg = err instanceof Error ? err.message : String(err)
    getLogger().error('[quote-stub] unhandled error', { error: msg })
    if (!res.headersSent) {
      res.status(500).json({ errorCode: 'INTERNAL', detail: msg })
    }
  })

  const port = Number(process.env.BACKEND_PORT) || 4000
  const host = process.env.HOST ?? '0.0.0.0'

  try {
    const { setBackendE2eProcessIdentity } = await import('./e2e/backendProcessE2eTrace.js')
    setBackendE2eProcessIdentity({ role: 'quote-stub', listenPort: port })
    if (process.env.PLAYWRIGHT_E2E === '1' || process.env.IS_E2E_TEST === 'true') {
      const { recordE2eBackendTrace } = await import('utilities/src/e2e/recordBackendIssue.js')
      const { registerE2eBackendDiaryWriter } = await import(
        'utilities/src/e2e/recordPagesFunctionsE2eTrace.js'
      )
      registerE2eBackendDiaryWriter(recordE2eBackendTrace)
    }
  } catch (e) {
    getLogger().warn('[quote-stub] E2E process identity registration failed (non-critical)', {
      error: e instanceof Error ? e.message : String(e),
    })
  }

  const httpServer = createServer(app)
  attachHttpListenErrorHandler(httpServer, { port, host, serviceLabel: 'quote-stub' })
  httpServer.listen(port, host, () => {
    getLogger().info(
      `[quote-stub] listening on http://${host}:${port} (GET /api/quote only; no Postgres)`,
    )
  })
}

main().catch((e) => {
  // eslint-disable-next-line no-console
  console.error('[quote-stub] fatal', e)
  process.exit(1)
})
