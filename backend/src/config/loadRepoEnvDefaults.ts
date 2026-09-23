/**
 * 仓库根目录环境文件的加载入口（幂等）。
 *
 * 加载顺序（后者覆盖前者，shell/CI 已注入的 `process.env` 仍优先）：
 * 1. `.env.defaults` — 共享默认（可提交）
 * 2. `.env` — 本地覆盖（gitignored）
 * 3. `.env.local` — 敏感信息（gitignored；如 Statsig Client SDK Key）
 *
 * - 路径固定：`path.join(getRepoRootDir(), …)`，避免各模块各自 `resolve` 出不同路径。
 * - 与 `loadEnvWithTier.ts` 配合：先 `loadRepoEnvDefaultsOnce()`，再 `applyLocalDataTierFromEnv()`。
 *
 * 入口 `index.ts` 已最先 `import './config/loadEnvWithTier.js'`，其它模块再调用本函数时仅为 no-op。
 */
import dotenv from 'dotenv'
import fs from 'fs'
import path from 'path'
import { getRepoRootDir } from '../utils/runtimePaths.js'

let repoEnvDefaultsLoaded = false

export function loadRepoEnvDefaultsOnce(): void {
  if (repoEnvDefaultsLoaded) {
    return
  }
  repoEnvDefaultsLoaded = true

  const repoRoot = getRepoRootDir()
  const overlayPaths =
    process.env.NODE_ENV === 'test'
      ? []
      : [path.join(repoRoot, '.env'), path.join(repoRoot, '.env.local')]
  const layeredPaths = [path.join(repoRoot, '.env.defaults'), ...overlayPaths]

  // Documented contract: shell/CI already on `process.env` wins over file overlays.
  const preexisting = { ...process.env }

  for (const envPath of layeredPaths) {
    if (!fs.existsSync(envPath)) {
      continue
    }
    dotenv.config({
      path: envPath,
      // Later files override earlier files; shell keys restored below.
      override: envPath.endsWith('.env.defaults') ? false : true,
    })
  }

  for (const [key, value] of Object.entries(preexisting)) {
    if (value !== undefined) {
      process.env[key] = value
    }
  }

  mirrorPairedEnvVars('STATSIG_PROXY_URL_OVERRIDE', 'REACT_APP_STATSIG_PROXY_URL_OVERRIDE')
  mirrorPairedEnvVars('GATING_USE_LOCAL', 'REACT_APP_GATING_USE_LOCAL')
}

/** When only one of a paired env var is set (e.g. backend vs REACT_APP_*), mirror for parity report + frontend. */
function mirrorPairedEnvVars(primary: string, secondary: string): void {
  const a = process.env[primary]?.trim()
  const b = process.env[secondary]?.trim()
  if (a) {
    process.env[secondary] = a
  } else if (b) {
    process.env[primary] = b
  }
}

/** 仅测试：重置幂等标志 */
export function resetLoadRepoEnvDefaultsForTests(): void {
  repoEnvDefaultsLoaded = false
}
