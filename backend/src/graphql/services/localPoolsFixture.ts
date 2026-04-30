/**
 * 测试与 Jest stub 共用的「已提交」localPools 片段：从仓库内 JSON 读取，避免 `getLocalPoolsByChainId` 恒返回 [] 掩盖解析/字段回归。
 * 生产仍由 `localDataService` 读 `apps/web/public`（或 WEB_DATA_DIR）下完整文件。
 */
import fs from 'fs'
import path from 'path'

import { ALL_NETWORKS_ARG } from '../../constants/enabledChains.js'
import type { LocalPoolDataSource } from '../../types/dataSource.types.js'

/** 相对 backend 进程 cwd（Jest 通常为 `backend/`） */
const FIXTURE_RELATIVE = 'src/graphql/services/__fixtures__/localPools.min.json'

let cachedPools: LocalPoolDataSource[] | undefined

function fixtureAbsolutePath(): string {
  return path.join(process.cwd(), FIXTURE_RELATIVE)
}

function readAllPools(): LocalPoolDataSource[] {
  if (cachedPools !== undefined) {
    return cachedPools
  }
  const p = fixtureAbsolutePath()
  if (!fs.existsSync(p)) {
    throw new Error(
      `[localPoolsFixture] Missing committed fixture at ${p}. Add or restore localPools.min.json so tests exercise real JSON shape.`,
    )
  }
  const raw = fs.readFileSync(p, 'utf8')
  const parsed = JSON.parse(raw) as unknown
  if (!Array.isArray(parsed)) {
    throw new Error(`[localPoolsFixture] ${FIXTURE_RELATIVE} must be a JSON array of pool objects.`)
  }
  cachedPools = parsed as LocalPoolDataSource[]
  return cachedPools
}

/** 单测之间需要重读磁盘时可调用 */
export function clearLocalPoolsFixtureCache(): void {
  cachedPools = undefined
}

/**
 * 按链过滤 fixture 池子；`ALL_NETWORKS` / `ALL_NETWORKS_ARG` 返回全量副本。
 */
export function loadLocalPoolsFixture(chainId: number | string): LocalPoolDataSource[] {
  const all = readAllPools()
  const asStr = String(chainId).trim()
  if (asStr === ALL_NETWORKS_ARG) {
    return [...all]
  }
  const n = typeof chainId === 'number' ? chainId : Number.parseInt(asStr, 10)
  if (!Number.isFinite(n) || n <= 0) {
    return []
  }
  return all.filter((pool) => pool.chainId === n)
}
