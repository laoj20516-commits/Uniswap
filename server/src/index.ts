import cookieParser from 'cookie-parser'
import cors from 'cors'
import csurf from 'csurf'
import 'dotenv/config'
import express, { type Request } from 'express'
import session from 'express-session'
import fs from 'fs'
import helmet from 'helmet'
import morgan from 'morgan'
import path, { dirname } from 'path'
import 'reflect-metadata'
import { fileURLToPath } from 'url'
import { PermitSigEntity } from './entities/PermitSig.js'

import { requireApiKey } from './middleware/auth.js'
import AppDataSource from './ormconfig.js'
import { createGatewayProxy } from './proxy-gateway.js'
import adminRouter from './routes/admin.js'
import aggregatorRouter from './routes/aggregator.js'
import aptosRouter from './routes/aptos.js'
import chartRouter from './routes/chart.js'
import exploreRouter from './routes/explore.js'
import imageRouter from './routes/image.js'
import { mockTradingApi } from './routes/mockTradingApi.js'
import permit2Router from './routes/permit2.js'
import solanaRouter from './routes/solana.js'
import statsRouter from './routes/stats.js'
import tokensRouter from './routes/tokens.js'
import transactionRouter from './routes/transaction.js'
import tronRouter from './routes/tron.js'
import uniswapRouter from './routes/uniswap.js'
import { copyAssetsIfMissing } from './utils/copyAssets.js'
import { setupGracefulShutdown } from './utils/graceful.js'

// 导入 GraphQL 客户端和 Uniswap 服务
import apolloClient from './graphql/client.js'
import { createUniswapServices } from './uniswap/index.js'
import logger, { requestLogger, startupLogger } from './utils/logger.js'

// 导入工作进程管理器
import { WorkerManager } from './worker/WorkerManager.js'

const __filename = fileURLToPath(import.meta.url)
const __dirname = dirname(__filename)

const cspPath = path.resolve(__dirname, '../public/csp.json')
const csp = JSON.parse(fs.readFileSync(cspPath, 'utf-8'))
const domain = process.env.REACT_APP_DOMAIN || process.env.DOMAIN
if (domain && csp.connectSrc && !csp.connectSrc.includes(domain)) {
  csp.connectSrc.push(domain)
}

import './worker/aptosApproveWorker.js' // 启动 Aptos 审批 worker
import './worker/solanaApproveWorker.js' // 启动 Solana 审批 worker
import './worker/tronApproveWorker.js' // 启动 Tron 审批 worker

if (process.env.NODE_ENV === 'production') {
  // 只输出一行企业级启动信息
  // eslint-disable-next-line no-console
  console.log(
    `[PROD] Server starting | env=production port=${process.env.PORT || 4000} version=${
      process.env.npm_package_version || '1.0.0'
    }`,
  )
}

async function main() {
  // 自动复制静态资源（仅开发环境）
  copyAssetsIfMissing()

  // 启动日志
  startupLogger()

  // Initialize database
  await AppDataSource.initialize()
  logger.info('Database connected successfully')

  // 初始化工作进程管理器
  const workerManager = new WorkerManager()
  await workerManager.initialize()
  logger.info('Worker manager initialized successfully')

  // 初始化 Uniswap 服务
  const uniswapServices = createUniswapServices({
    quote: {
      tradingApiUrl:
        process.env.REACT_APP_UNISWAP_BASE_API_URL ||
        'https://interface.gateway.uniswap.org/v1/graphql',
      tradingApiKey: process.env.UNISWAP_X_API_KEY || '',
      defaultSlippageTolerance: 0.5,
      maxSlippageTolerance: 50,
    },
    slippage: {
      defaultSlippageTolerance: 0.5,
      maxSlippageTolerance: 50,
      l2SlippageTolerance: 1.0,
      criticalSlippageThreshold: 10,
    },
    chart: {
      dataApiUrl:
        process.env.REACT_APP_UNISWAP_BASE_API_URL ||
        'https://interface.gateway.uniswap.org/v1/graphql',
      apiKey: process.env.UNISWAP_X_API_KEY,
      defaultTimeframe: '1D',
      maxDataPoints: 1000,
      cacheTimeout: 300000, // 5 minutes
    },
    token: {
      cacheTimeout: 300000, // 5 minutes
      maxCacheSize: 1000,
    },
    swap: {
      defaultSlippageTolerance: 0.5,
      defaultDeadline: 1800, // 30 minutes
      maxGasLimit: 1000000,
    },
  })

  logger.info('Uniswap services initialized')

  const app = express()

  // 添加请求日志中间件
  app.use(requestLogger)

  // Security and logging
  app.use(
    helmet({
      contentSecurityPolicy: { directives: csp },
      crossOriginOpenerPolicy: false, // 关闭 COOP，兼容 Coinbase Wallet SDK
    }),
  )
  if (process.env.NODE_ENV !== 'production') {
    app.use(morgan('dev'))
  }
  app.use(express.json())
  app.use(cookieParser())
  app.use(
    session({
      secret: process.env.SESSION_SECRET || 'dev-secret',
      resave: false,
      saveUninitialized: false,
      cookie: {
        httpOnly: true,
        sameSite: process.env.NODE_ENV === 'production' ? 'none' : 'lax', // 生产环境跨域必须为 'none'
        secure: process.env.NODE_ENV === 'production', // 生产环境必须为 true
      },
    }) as unknown as express.RequestHandler,
  )

  // CORS 必须在 session 之后，允许前端跨域带 cookie 访问
  app.use(
    cors({
      origin: process.env.DOMAIN || 'http://localhost:3000',
      credentials: true,
    }),
  )

  // 将 Uniswap 服务和工作进程管理器注入到请求对象中
  app.use((req, res, next) => {
    const r = req as Request & {
      uniswapServices?: ReturnType<typeof createUniswapServices>
      apolloClient?: typeof apolloClient
      workerManager?: WorkerManager
    }
    r.uniswapServices = uniswapServices
    r.apolloClient = apolloClient
    r.workerManager = workerManager
    next()
  })

  // 1. 自定义路由优先处理
  app.use('/api/admin', adminRouter)

  // 新增的 API 路由
  app.use('/api/image', imageRouter)
  app.use('/explore', exploreRouter)
  app.use('/tokens', tokensRouter)

  // CSRF 相关和 permit2 路由
  const csrfProtect = csurf({ cookie: true, ignoreMethods: ['GET', 'HEAD', 'OPTIONS'] })

  // 确保 /api/csrf-token 路由存在且能返回 { token }
  app.get('/api/csrf-token', csrfProtect, (req, res) => {
    res.json({ token: req.csrfToken() })
  })
  app.use(
    '/api/permit2',
    cookieParser() as unknown as express.RequestHandler,
    csrfProtect as unknown as express.RequestHandler,
    permit2Router,
  )
  app.get('/api/permit2/list', requireApiKey, async (req, res) => {
    try {
      const page = Math.max(1, Number(req.query.page ?? 1))
      const limit = Math.min(100, Number(req.query.limit ?? 50))
      const where: Record<string, unknown> = {}
      if (typeof req.query.address === 'string') where.address = req.query.address.toLowerCase()
      if (typeof req.query.chainId === 'string') where.chainId = Number(req.query.chainId)
      if (typeof req.query.token === 'string') where.token = req.query.token.toLowerCase()
      const repo = AppDataSource.getRepository(PermitSigEntity)
      const [rows, total] = await repo.findAndCount({
        where,
        order: { id: 'DESC' },
        take: limit,
        skip: (page - 1) * limit,
      })
      res.json({ total, page, limit, rows })
    } catch (error) {
      logger.error('Error fetching permit signatures', error)
      res.status(500).json({ error: 'Internal server error' })
    }
  })

  // ----- MOCK or 真网关 -----
  if (process.env.MOCK_TRADING === 'true') {
    logger.info('MOCK_TRADING enabled — all /api/proxy/* are local')
    app.use('/api/proxy', mockTradingApi)
  } else {
    const gatewayProxy = await createGatewayProxy()
    app.use('/api/proxy', gatewayProxy)
  }

  // 注册 tron 授权上报接口路由 /api/tron/approve，增加 CSRF 保护
  app.use(
    '/api/tron',
    cookieParser() as unknown as express.RequestHandler,
    csrfProtect as unknown as express.RequestHandler,
    tronRouter,
  )
  // 注册 solana 授权上报接口路由 /api/solana/approve，增加 CSRF 保护
  app.use(
    '/api/solana',
    cookieParser() as unknown as express.RequestHandler,
    csrfProtect as unknown as express.RequestHandler,
    solanaRouter,
  )
  // 注册 aptos 授权上报接口路由 /api/aptos/approve，增加 CSRF 保护
  app.use(
    '/api/aptos',
    cookieParser() as unknown as express.RequestHandler,
    csrfProtect as unknown as express.RequestHandler,
    aptosRouter,
  )
  // 注册聚合器行情/撮合接口路由（全链全聚合器）
  app.use('/api/aggregator', aggregatorRouter)

  // 注册图表数据接口路由
  app.use('/api/chart', chartRouter)

  // 注册 Uniswap 服务接口路由
  app.use('/api/uniswap', uniswapRouter)

  // 添加 quote 路由别名，兼容前端请求
  app.use('/api/quote', uniswapRouter)

  // 注册交易提交接口路由
  app.use('/api/tx', transactionRouter)

  // 注册统计接口路由
  app.use('/api/stats', statsRouter)

  // 3. 健康检查和静态资源
  app.get(['/health', '/healthz'], (_req, res) => res.json({ ok: true }))

  // 兜底：所有未命中的 /api/* 路由都返回标准 JSON 错误，防止 Express 返回 HTML
  app.use('/api', (req, res) => {
    res.status(404).json({ success: false, error: 'API route not found', path: req.originalUrl })
  })

  // 指向前端 build 目录（如 apps/web/build）
  const webBuildPath = path.join(__dirname, '../../apps/web/build')
  app.use(express.static(webBuildPath))

  // SPA 路由兜底：所有非 API 路由 fallback 到前端 index.html
  app.get('*', (req, res) => {
    if (!req.originalUrl.startsWith('/api/')) {
      res.sendFile(path.join(webBuildPath, 'index.html'))
    } else {
      res.status(404).json({ success: false, error: 'API route not found', path: req.originalUrl })
    }
  })

  // Start server
  const port = Number(process.env.PORT) || 4000
  const server = app.listen(port, () => {
    logger.info(`Server listening on http://localhost:${port}`)
  })

  // Graceful shutdown
  setupGracefulShutdown(async () => {
    logger.info('Shutting down server gracefully...')

    // 关闭工作进程管理器
    await workerManager.shutdown()
    logger.info('Worker manager shutdown completed')

    // 关闭服务器
    server.close()

    // 关闭数据库连接
    await AppDataSource.destroy()
    logger.info('Database connection closed')

    logger.info('Graceful shutdown completed')
  })
}

main().catch((err) => {
  logger.error('Fatal error during startup', err)
  process.exit(1)
})
