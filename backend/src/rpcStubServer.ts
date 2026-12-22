/**
 * 仅 POST /api/rpc 的轻量 HTTP 服务（stub）。
 *
 * - 与完整后端同源：`routes/rpcProxy` + `utils/rpcConfig.getOrderedRpcUrls`（含 `REACT_APP_LOCAL_ANVIL_FORK` → 本机 8545/8546）。
 * - 不注册 GraphQL、ConnectRPC、Trading API、TypeORM。
 *
 * 启动顺序（生产 liveness / readiness）：
 * 1. 先 `listen` + `GET /health`（进程存活，bootstrap 可尽早探测）
 * 2. 再 `initializeRpcConfig` 并挂载 `POST /api/rpc` + `GET /readyz`（完整 RPC 代理能力）
 *
 * 启动（自仓库根或 backend 目录，与 `quoteStubServer` 相同 env 加载）：
 *   yarn workspace backend dev:rpc-stub（脚本带 BACKEND_CLI_QUIET_STARTUP=1，避免打印与完整后端相同的「开发环境配置」/BACKEND_PORT 误导）
 * 默认监听端口 4001（`RPC_STUB_PORT`，与可选的 `REACT_APP_DEV_RPC_STUB_URL=http://127.0.0.1:4001` 对齐；兼容 `BACKEND_PORT` 覆盖）。
 *
 * **与 `REACT_APP_RPC_USE_BACKEND_PROXY=true` 配合**：浏览器仍只打同源 `/api/rpc?chainId=...`，无需 `REACT_APP_RPC_USE_BACKEND_PROXY=false`。
 * 本进程需能解析到 Anvil 时，在 shell 或 `.env.local` 中设 `REACT_APP_LOCAL_ANVIL_FORK=true`（前端构建可保持默认 false）。
 *
 * 环境：根目录 `.env.defaults` + `backend/.env`（见 `config/loadEnvWithTier`）。
 */

import './config/loadEnvWithTier.js'

import cors from 'cors'
import express, { type NextFunction, type Request, type Response } from 'express'
import { createServer } from 'http'
import helmet from 'helmet'
import morgan from 'morgan'

import rpcProxyRouter from './routes/rpcProxy.js'
import { attachHttpListenErrorHandler } from './utils/httpServerListen.js'
import { getLogger } from './utils/logger.js'
import { initializeRpcConfig } from './utils/rpc.js'

async function listenHttp(
  httpServer: ReturnType<typeof createServer>,
  port: number,
  host: string,
): Promise<void> {
  await new Promise<void>((resolve, reject) => {
    const onError = (err: Error): void => {
      httpServer.off('listening', onListening)
      reject(err)
    }
    const onListening = (): void => {
      httpServer.off('error', onError)
      resolve()
    }
    httpServer.once('error', onError)
    httpServer.once('listening', onListening)
    httpServer.listen(port, host)
  })
}

async function main(): Promise<void> {
  /** 与完整后端 `BACKEND_PORT` 解耦；手工脚本仍可用 `BACKEND_PORT=4001` 覆盖 */
  const portRaw = process.env.RPC_STUB_PORT ?? process.env.BACKEND_PORT ?? '4001'
  const port = Number.parseInt(String(portRaw), 10) || 4001
  const host = process.env.HOST ?? '0.0.0.0'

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
  app.use(express.json())

  let rpcReady = false

  // Liveness: available as soon as the process accepts connections (k8s / bootstrap probe).
  app.get(['/health', '/healthz'], (_req, res) => {
    res.json({ ok: true, service: 'rpc-stub', ready: rpcReady })
  })

  app.get('/', (_req, res) => {
    res.json({
      service: 'backend-rpc-stub',
      ready: rpcReady,
      endpoints: ['GET /health', 'GET /readyz', 'POST /api/rpc?chainId=<id>'],
      docs: 'Same JSON-RPC proxy as full backend; body JSON-RPC 2.0. Use with local Anvil: set REACT_APP_LOCAL_ANVIL_FORK=true for this process.',
    })
  })

  // Readiness: full /api/rpc capability after RPC config + route mount.
  app.get(['/readyz', '/ready'], (_req, res) => {
    if (!rpcReady) {
      res.status(503).json({ ok: false, service: 'rpc-stub', ready: false })
      return
    }
    res.json({ ok: true, service: 'rpc-stub', ready: true })
  })

  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    const msg = err instanceof Error ? err.message : String(err)
    getLogger().error('[rpc-stub] unhandled error', { error: msg })
    if (!res.headersSent) {
      res.status(500).json({ errorCode: 'INTERNAL', detail: msg })
    }
  })

  try {
    const { setBackendE2eProcessIdentity } = await import('./e2e/backendProcessE2eTrace.js')
    setBackendE2eProcessIdentity({ role: 'rpc-stub', listenPort: port })
    if (process.env.PLAYWRIGHT_E2E === '1' || process.env.IS_E2E_TEST === 'true') {
      const { recordE2eBackendTrace } = await import('utilities/src/e2e/recordBackendIssue.js')
      const { registerE2eBackendDiaryWriter } = await import(
        'utilities/src/e2e/recordPagesFunctionsE2eTrace.js'
      )
      registerE2eBackendDiaryWriter(recordE2eBackendTrace)
    }
  } catch (e) {
    getLogger().warn('[rpc-stub] E2E process identity registration failed (non-critical)', {
      error: e instanceof Error ? e.message : String(e),
    })
  }

  const httpServer = createServer(app)
  attachHttpListenErrorHandler(httpServer, { port, host, serviceLabel: 'rpc-stub' })
  await listenHttp(httpServer, port, host)
  getLogger().info(
    `[rpc-stub] listening on http://${host}:${port} (liveness /health; initializing RPC proxy…)`,
  )

  try {
    initializeRpcConfig()
  } catch (e) {
    getLogger().warn('[rpc-stub] RPC config init failed (non-fatal)', {
      error: e instanceof Error ? e.message : String(e),
    })
  }

  app.post('/api/rpc', rpcProxyRouter())
  rpcReady = true
  getLogger().info(
    `[rpc-stub] ready on http://${host}:${port} (POST /api/rpc + /readyz). Anvil: set REACT_APP_LOCAL_ANVIL_FORK=true when proxying to 127.0.0.1:8545`,
  )
}

main().catch((e) => {
  // eslint-disable-next-line no-console
  console.error('[rpc-stub] fatal', e)
  process.exit(1)
})
