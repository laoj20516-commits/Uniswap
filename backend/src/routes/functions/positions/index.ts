/**
 * positions 路由聚合
 * - v2: /positions/v2/:chain/:pairAddress → queryPoolWeb 动态 meta
 * - v3: /positions/v3/:chain/:tokenId → 默认 meta（可后续扩展 subgraph）
 * - v4: /positions/v4/:chain/:tokenId → 默认 meta
 */

import express from 'express'
import v2Router from './v2.js'
import v3Router from './v3.js'
import v4Router from './v4.js'

const router = express.Router()
router.use(v2Router)
router.use(v3Router)
router.use(v4Router)

export default router
