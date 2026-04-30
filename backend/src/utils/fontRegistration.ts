/**
 * node-canvas：仅在磁盘上存在 Inter TTF 时调用 registerFont。
 * OG/图片路由（generateTokenImage 等）通过 fontUtils.getFontFamily 绘制文字；无字体文件时依赖系统/回退，不刷屏启动日志。
 */
import { registerFont } from 'canvas'
import fs from 'fs'
import path from 'path'
import { getBackendRootDir, getBackendSrcDir, getRepoRootDir } from './runtimePaths.js'

function interTtfPaths(): string[] {
  return [
    path.join(process.cwd(), 'dist/assets/fonts/Inter-Regular.ttf'),
    path.join(process.cwd(), 'src/assets/fonts/Inter-Regular.ttf'),
    path.join(getBackendSrcDir(), 'assets', 'fonts', 'Inter-Regular.ttf'),
    path.join(getBackendRootDir(), 'assets', 'fonts', 'Inter-Regular.ttf'),
    // 与 monorepo UI 包共用一份 TTF（若存在）：packages/ui/src/assets/fonts
    path.join(getRepoRootDir(), 'packages', 'ui', 'src', 'assets', 'fonts', 'Inter-Regular.ttf'),
  ]
}

let ensureDone = false
let registeredAt: string | undefined

/** 尝试注册 Inter（至多一次，无 info 日志） */
export function ensureInterRegisteredForCanvas(): void {
  if (ensureDone) {return}
  ensureDone = true
  for (const p of interTtfPaths()) {
    try {
      if (!fs.existsSync(p)) {continue}
      const st = fs.statSync(p)
      if (!st.isFile() || st.size < 4096) {continue}
      registerFont(p, { family: 'Inter' })
      registeredAt = p
      return
    } catch {
      /* try next */
    }
  }
}

/** @deprecated 与 font-health-check 脚本兼容 */
export function registerInterFont(): void {
  ensureInterRegisteredForCanvas()
}

export function getFontStatus(fontName: string):
  | {
      registered: boolean
      fontFamily: string
      fontPath: string
      fallbackUsed: boolean
      error?: string
    }
  | undefined {
  if (fontName !== 'Inter') {return undefined}
  ensureInterRegisteredForCanvas()
  const ok = !!registeredAt
  return {
    registered: ok,
    fontFamily: 'Inter',
    fontPath: registeredAt ?? '',
    fallbackUsed: ensureDone && !ok,
    ...(ensureDone && !ok
      ? { error: 'Inter TTF not found; canvas uses getFontFamily() fallbacks' }
      : {}),
  }
}

export function getFontHealthCheck(): {
  status: 'healthy' | 'warning' | 'error'
  details: Record<string, unknown>
} {
  ensureInterRegisteredForCanvas()
  if (registeredAt) {
    return { status: 'healthy', details: { interPath: registeredAt } }
  }
  return {
    status: 'warning',
    details: {
      message: 'Inter-Regular.ttf not loaded; node-canvas may use system fonts for drawing',
    },
  }
}

export function isFontRegistered(fontName: string): boolean {
  if (fontName !== 'Inter') {return false}
  ensureInterRegisteredForCanvas()
  return !!registeredAt
}

/** 未使用；保留与旧导出兼容 */
export function getFontCSS(_fontName: string): string {
  return ''
}
