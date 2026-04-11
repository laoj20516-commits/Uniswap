/**
 * 仓库根目录 `.env.defaults` 的唯一加载入口（幂等）。
 *
 * - 路径固定：`path.join(getRepoRootDir(), '.env.defaults')`，避免各模块各自 `resolve` 出不同路径。
 * - `override: false`：后写入的 process.env（容器/CI 注入）优先。
 * - 与 `loadEnvWithTier.ts` 配合：先 `loadRepoEnvDefaultsOnce()`，再 `applyLocalDataTierFromEnv()`。
 *
 * 入口 `index.ts` 已最先 `import './config/loadEnvWithTier.js'`，其它模块再调用本函数时仅为 no-op。
 */
import fs from 'fs'
import path from 'path'
import dotenv from 'dotenv'
import { getRepoRootDir } from '../utils/runtimePaths.js'

let repoEnvDefaultsLoaded = false

export function loadRepoEnvDefaultsOnce(): void {
  if (repoEnvDefaultsLoaded) {
    return
  }
  repoEnvDefaultsLoaded = true

  const repoRoot = getRepoRootDir()
  const defaultsPath = path.join(repoRoot, '.env.defaults')
  if (!fs.existsSync(defaultsPath)) {
    return
  }

  dotenv.config({ path: defaultsPath, override: false })
}

/** 仅测试：重置幂等标志 */
export function resetLoadRepoEnvDefaultsForTests(): void {
  repoEnvDefaultsLoaded = false
}
