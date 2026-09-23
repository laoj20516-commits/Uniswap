/**
 * 仅 ConnectRPC `/v2/*`（与 DataApi SubmitReport）的轻量 HTTP 服务（stub）。
 *
 * - 与完整后端同源：`registerDataApiSubmitReportRoute` + `registerConnectRpcEndpoints`（`routes/connectrpc/index.ts`）。
 * - 不注册 GraphQL、Trading API、TypeORM、静态资源、`/api/rpc` 等。
 * - 适合：不接 Postgres、只跑 Explore / Pools / Search / ConversionProxy / EmbeddedWallet 转发，
 *   或与 `VERIFY_CONNECT_RPC_*` / 前端 `CONNECT_RPC_BASE` 对齐做契约校验。
 *
 * 启动（仓库根或 backend 目录）：
 *   yarn workspace backend dev:connectrpc-stub
 *
 * 校验脚本（须另开终端，BASE 无尾斜杠、无 `/v2`）：
 *   CONNECT_RPC_BASE=http://127.0.0.1:4002 yarn workspace backend verify:connectrpc-frontend-parity
 *
 * 前端直连同一 stub：`packages/uniswap/src/config.ts` 的 `apiBaseUrlV2Override`（如 web 环境变量
 * `API_BASE_URL_V2_OVERRIDE=http://127.0.0.1:4002/v2`），`getConnectRpcBaseUrl()` 即指向该 origin（见 `data/rest/base.ts`）。
 *
 * 默认监听 `CONNECT_RPC_STUB_PORT`（缺省 **4002**，避免与 `dev:quote-stub` 的 `BACKEND_PORT`、
 * `dev:rpc-stub` 的 `RPC_STUB_PORT=4001` 冲突）；仍可用 `BACKEND_PORT` 覆盖。
 *
 * 未实现的 `/v2/*` 与完整后端相同：由 `createConnectRpcProxyMiddleware` 转发到 `CONNECT_RPC_PRODUCTION_GATEWAY_URL`
 *（开发环境）；勿在公网暴露本进程若介意上游转发。
 *
 * 环境：根目录 `.env.defaults` + `backend/.env`（见 `config/loadEnvWithTier`）。
 */

import './config/loadEnvWithTier.js'

import cors from 'cors'
import express, { type NextFunction, type Request, type Response } from 'express'
import helmet from 'helmet'
import { createServer } from 'http'
import morgan from 'morgan'

import { bootstrapLocalDataSourceApi } from './graphql/services/localDataService.js'
import { registerDataApiSubmitReportRoute } from './routes/connectrpc/dataApiSubmitReportRoute.js'
import { registerConnectRpcEndpoints } from './routes/connectrpc/index.js'
import { attachHttpListenErrorHandler } from './utils/httpServerListen.js'
import { getLogger } from './utils/logger.js'
import { initializeRpcConfig } from './utils/rpc.js'

function applyConnectRpcStubEnvDefaults(): void {
  // 与 graphQLcache 约定一致：`DISABLE_CACHE=true` 时不调度全图 CacheCleanupManager（见 graphQLcache.ts 模块底部注释）。
  if (process.env.DISABLE_CACHE !== 'true') {
    process.env.DISABLE_CACHE = 'true'
  }
}

async function main(): Promise<void> {
  applyConnectRpcStubEnvDefaults()

  const { stats: unifiedStats } = bootstrapLocalDataSourceApi()
  if (unifiedStats.fileExists && (unifiedStats.poolsCount > 0 || unifiedStats.tokensCount > 0)) {
    getLogger().info('[connectrpc-stub] unified data source preloaded', {
      resolvedPath: unifiedStats.resolvedPath,
      tokensCount: unifiedStats.tokensCount,
      poolsCount: unifiedStats.poolsCount,
      localTokensCount: unifiedStats.localTokensCount,
    })
  } else {
    getLogger().warn(
      '[connectrpc-stub] unified data source missing or empty — Explore/Pools 等可能无数据',
      {
        resolvedPath: unifiedStats.resolvedPath,
        fileExists: unifiedStats.fileExists,
      },
    )
  }

  try {
    initializeRpcConfig()
  } catch (e) {
    getLogger().warn('[connectrpc-stub] RPC config init failed (non-fatal)', {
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

  app.get(['/health', '/healthz'], (_req, res) => {
    res.json({ ok: true, service: 'connectrpc-stub' })
  })

  app.get('/', (_req, res) => {
    res.json({
      service: 'backend-connectrpc-stub',
      endpoints: [
        'GET /health',
        'ALL /v2/data.v1.DataApiService/SubmitReport',
        'ALL /v2/uniswap.explore.v1.ExploreStatsService/*',
        'ALL /v2/pools.v1.PoolsService/*',
        'ALL /v2/search.v1.SearchService/*',
        'ALL /v2/uniswap.liquidity.v2.LiquidityService/HookList',
        'ALL /v2/conversionproxy.v1.ConversionProxyService/*',
        'ALL /v2/uniswap.embeddedwallet.v1.EmbeddedWalletService/*',
        '… + /v2 catch-all proxy for unregistered Connect paths',
      ],
      docs: 'Parity: CONNECT_RPC_BASE=http://127.0.0.1:4002 yarn workspace backend verify:connectrpc-frontend-parity (default stub port; override CONNECT_RPC_STUB_PORT if needed).',
    })
  })

  registerDataApiSubmitReportRoute(app)
  await registerConnectRpcEndpoints(app)

  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    const msg = err instanceof Error ? err.message : String(err)
    getLogger().error('[connectrpc-stub] unhandled error', { error: msg })
    if (!res.headersSent) {
      res.status(500).json({ code: 'INTERNAL', message: msg, detail: msg })
    }
  })

  const portRaw = process.env.CONNECT_RPC_STUB_PORT ?? process.env.BACKEND_PORT ?? '4002'
  const port = Number.parseInt(String(portRaw), 10) || 4002
  const host = process.env.HOST ?? '0.0.0.0'

  try {
    const { setBackendE2eProcessIdentity } = await import('./e2e/backendProcessE2eTrace.js')
    setBackendE2eProcessIdentity({ role: 'connect-rpc-stub', listenPort: port })
    if (process.env.PLAYWRIGHT_E2E === '1' || process.env.IS_E2E_TEST === 'true') {
      const { recordE2eBackendTrace } = await import('utilities/src/e2e/recordBackendIssue.js')
      const { registerE2eBackendDiaryWriter } = await import(
        'utilities/src/e2e/recordPagesFunctionsE2eTrace.js'
      )
      registerE2eBackendDiaryWriter(recordE2eBackendTrace)
    }
  } catch (e) {
    getLogger().warn('[connectrpc-stub] E2E process identity registration failed (non-critical)', {
      error: e instanceof Error ? e.message : String(e),
    })
  }

  const httpServer = createServer(app)
  attachHttpListenErrorHandler(httpServer, { port, host, serviceLabel: 'connectrpc-stub' })
  httpServer.listen(port, host, () => {
    getLogger().info(
      `[connectrpc-stub] listening on http://${host}:${port} (/v2 ConnectRPC + DataApi SubmitReport; no Postgres)`,
    )
  })
}

main().catch((e) => {
  // eslint-disable-next-line no-console
  console.error('[connectrpc-stub] fatal', e)
  process.exit(1)
})
