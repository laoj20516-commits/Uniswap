/**
 * 对应 apps/web/functions/api/image/
 *
 * - tokens/[[index]].tsx → tokens.ts (TokenWeb)
 * - pools/[[index]].tsx  → pools.ts (V3Pool+V2Pair)
 */

import express from 'express'
import tokensRouter from './tokens.js'
import poolsRouter from './pools.js'

const router = express.Router()
router.use(tokensRouter)
router.use(poolsRouter)

export default router
