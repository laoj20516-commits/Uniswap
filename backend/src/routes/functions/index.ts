/**
 * server/routes/functions - 对应 apps/web/functions
 *
 * 目录层级与前端一致，服务名称对应：
 *
 *   functions/
 *   ├── defaultMeta.ts      → [[index]]  paths 默认 meta
 *   ├── explore/
 *   │   ├── tokens.ts       → explore/tokens/[[index]]  (TokenWeb)
 *   │   └── pools.ts        → explore/pools/[[index]]   (V3Pool+V2Pair)
 *   ├── tokens.ts           → tokens/[[index]]          (TokenWeb, re-export)
 *   └── api/
 *       └── image/
 *           ├── index.ts
 *           ├── tokens.ts   → api/image/tokens/[[index]]
 *           └── pools.ts    → api/image/pools/[[index]]
 */

import express from 'express'
import { ensureFunctionsEnvDefaultsLoaded } from './utils/loadEnvDefaults.js'
import metaApiRouter from './metaApi.js'
import defaultMetaRouter from './defaultMeta.js'
import exploreTokensRouter from './explore/tokens.js'
import explorePoolsRouter from './explore/pools.js'
import tokensRouter from './tokens.js'
import positionsRouter from './positions/index.js'
import apiImageRouter from './api/image/index.js'
import configDiagnosticsRouter from './api/config/diagnostics.js'
import { API_IMAGE_PATH } from './utils/keys.js'

// Ensure functions routes always read env from repo-root .env.defaults.
ensureFunctionsEnvDefaultsLoaded()

const router = express.Router()

// GET /api/meta?url=... 返回 Data JSON，供前端 functions 用；优先于页面路由
router.use(metaApiRouter)
router.use(configDiagnosticsRouter)
// 具体路由优先（与 Cloudflare 文件路由顺序一致）
router.use(exploreTokensRouter)
router.use(explorePoolsRouter)
router.use(tokensRouter)
router.use(positionsRouter)
router.use(`/${API_IMAGE_PATH}`, apiImageRouter)
// [[index]] 兜底：paths 匹配时注入默认 meta
router.use(defaultMetaRouter)

export default router
