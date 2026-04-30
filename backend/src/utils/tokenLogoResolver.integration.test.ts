/**
 * tokenLogoResolver 集成测试：对真实目录做 coingecko 解析校验。
 * 不 mock fs / runtimePaths，使用真实的 getBackendWebDir()（backend/src/web）与
 * getAppsWebPublicDir() + '/web'（apps/web/public/web）解析 coingecko_uris.json。
 * 若任一目录存在 coingecko_uris.json，则取其中一条校验 resolveLogoUrlFromJson；
 * 若两处均无该文件则跳过用例。
 *
 * 运行：yarn test --testPathPattern="tokenLogoResolver.integration"
 */

/* eslint-disable @typescript-eslint/no-explicit-any */

declare const describe: (name: string, fn: () => void) => void
declare const it: (name: string, fn: () => void | Promise<void>) => void
declare const expect: (value: any) => {
  toBe: (expected: any) => void
  toBeNull: () => void
}
declare const beforeEach: (fn: () => void | Promise<void>) => void

import path from 'path'
import fs from 'fs'
import { getBackendWebDir, getAppsWebPublicDir } from './runtimePaths.js'
import {
  resolveLogoUrlFromJson,
  clearLogoResolverCacheForTesting,
  LOGO_URIS_FILENAMES,
} from './tokenLogoResolver.js'

const COINGECKO_FILENAME = LOGO_URIS_FILENAMES.COINGECKO

/** 真实查询目录：backend/src/web 与 apps/web/public/web（与 resolver 一致） */
function getRealBaseDirs(): string[] {
  return [
    getBackendWebDir(),
    path.join(getAppsWebPublicDir(), 'web'),
  ]
}

/** 在真实目录中定位 coingecko_uris.json，返回其绝对路径；不存在则返回 null */
function findRealCoingeckoPath(): string | null {
  for (const dir of getRealBaseDirs()) {
    const filePath = path.join(dir, COINGECKO_FILENAME)
    if (fs.existsSync(filePath)) {return filePath}
  }
  return null
}

/** 从真实 coingecko_uris.json 读出一条 (address, url)，用于校验 */
function getOneEntryFromRealCoingecko(): { address: string; url: string } | null {
  const filePath = findRealCoingeckoPath()
  if (!filePath) {return null}
  try {
    const raw = fs.readFileSync(filePath, 'utf-8')
    const parsed = JSON.parse(raw) as Record<string, string>
    const entries = Object.entries(parsed).filter(
      ([_, url]) =>
        typeof url === 'string' &&
        (url.startsWith('http://') || url.startsWith('https://') || url.startsWith('ipfs://'))
    )
    if (entries.length === 0) {return null}
    const [address, url] = entries[0]
    return { address, url }
  } catch {
    return null
  }
}

describe('tokenLogoResolver integration (real dirs: backend/src/web, apps/web/public/web)', () => {
  beforeEach(() => {
    clearLogoResolverCacheForTesting()
  })

  it('should resolve URL from real coingecko_uris.json in backend/src/web or apps/web/public/web', () => {
    const entry = getOneEntryFromRealCoingecko()
    if (!entry) {
      // 两处均无 coingecko_uris.json 时跳过，不强制要求仓库内一定有该文件
      return
    }
    const { address, url } = entry
    const resolved = resolveLogoUrlFromJson(1, address)
    expect(resolved).toBe(url)
  })

  it('should return null when address has no entry in any JSON', () => {
    const url = resolveLogoUrlFromJson(1, '0x0000000000000000000000000000000000000001')
    expect(url).toBeNull()
  })
})
