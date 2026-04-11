/**
 * 本地 token 未命中时异步执行已有脚本 `src/scripts/addTokenToLocalTokens.ts` 写入 localTokens.json，并清缓存。
 *
 * - production：关闭
 * - test：仅 LOCAL_DATA_BACKFILL_ON_MISS=1 时开启（避免 Jest 拉起子进程）
 * - development：默认开启；LOCAL_DATA_BACKFILL_ON_MISS=0 关闭
 *
 * LOCAL_DATA_BACKFILL_DEBOUNCE_MS（默认 15000）、LOCAL_DATA_BACKFILL_MAX_PER_FLUSH（默认 20）
 * LOCAL_DATA_BACKFILL_CONSOLIDATE=1：每轮后执行 yarn consolidate:unified-data-source
 */

import { spawn } from 'child_process'
import path from 'path'
import type { Chain } from '../types/chain.js'
import { AddressValidator } from '../graphql/utils/validation.js'
import { clearCaches } from '../graphql/services/localDataService.js'
import { clearCacheKey } from '../graphql/utils/graphQLcache.js'
import { CacheKeys } from '../graphql/utils/CacheKeyBuilder.js'
import { getBackendRootDir, getBackendWebDir } from '../utils/runtimePaths.js'
import { runYarnScript } from './localDataMaximizePipeline.js'
import { getLogger } from '../utils/logger.js'

/** addTokenToLocalTokens 写入的 JSON；日志里标明数据源路径 */
function localTokensBackfillMeta(): { dataTarget: string; writerScript: string } {
  return {
    dataTarget: path.join(getBackendWebDir(), 'localTokens.json'),
    writerScript: 'src/scripts/addTokenToLocalTokens.ts',
  }
}

const pendingKeys = new Set<string>()
let flushTimer: ReturnType<typeof setTimeout> | null = null
let flushing = false

function isBackfillEnabled(): boolean {
  if (process.env.NODE_ENV === 'production') {
    return false
  }
  const v = process.env.LOCAL_DATA_BACKFILL_ON_MISS
  if (v === '0' || v === 'false') {
    return false
  }
  if (process.env.NODE_ENV === 'test') {
    return v === '1' || v === 'true'
  }
  return true
}

function debounceMs(): number {
  const n = parseInt(process.env.LOCAL_DATA_BACKFILL_DEBOUNCE_MS ?? '15000', 10)
  return Number.isFinite(n) && n >= 500 ? n : 15000
}

function maxPerFlush(): number {
  const n = parseInt(process.env.LOCAL_DATA_BACKFILL_MAX_PER_FLUSH ?? '20', 10)
  return Number.isFinite(n) && n >= 1 ? Math.min(n, 200) : 20
}

function makeKey(chain: Chain, addressLower: string): string {
  return `${String(chain)}\n${addressLower}`
}

function parseKey(key: string): { chainStr: string; address: string } | null {
  const i = key.indexOf('\n')
  if (i <= 0) {
    return null
  }
  return { chainStr: key.slice(0, i), address: key.slice(i + 1) }
}

function isEvmHexAddress(addr: string): boolean {
  return /^0x[a-f0-9]{40}$/i.test(addr)
}

function runAddTokenScript(chainStr: string, address: string): Promise<number> {
  const cwd = getBackendRootDir()
  return new Promise((resolve, reject) => {
    const child = spawn('yarn', ['exec', 'tsx', 'src/scripts/addTokenToLocalTokens.ts', chainStr, address], {
      cwd,
      shell: true,
      env: process.env,
      stdio: ['ignore', 'pipe', 'pipe'],
    })
    let stderr = ''
    child.stderr?.on('data', (chunk: Buffer) => {
      stderr += chunk.toString()
    })
    child.on('error', reject)
    child.on('close', (code) => {
      if (code !== 0 && stderr) {
        getLogger().debug('localDataBackfillOnMiss: addToken stderr', {
          ...localTokensBackfillMeta(),
          chain: chainStr,
          address,
          stderr: stderr.slice(0, 2000),
        })
      }
      resolve(code ?? 1)
    })
  })
}

async function flushQueue(): Promise<void> {
  if (flushing) {
    return
  }
  flushing = true
  try {
    const keys = [...pendingKeys]
    pendingKeys.clear()
    if (keys.length === 0) {
      return
    }

    const limit = maxPerFlush()
    const slice = keys.slice(0, limit)
    for (const k of keys.slice(limit)) {
      pendingKeys.add(k)
    }

    getLogger().info('localDataBackfillOnMiss: flushing queue', {
      count: slice.length,
      ...localTokensBackfillMeta(),
    })

    for (const key of slice) {
      const parsed = parseKey(key)
      if (!parsed) {
        continue
      }
      const { chainStr, address } = parsed
      try {
        const code = await runAddTokenScript(chainStr, address)
        if (code === 0) {
          clearCacheKey(CacheKeys.token({ chain: chainStr as Chain, address }))
          getLogger().info('localDataBackfillOnMiss: addToken OK', {
            ...localTokensBackfillMeta(),
            chain: chainStr,
            address,
          })
        } else {
          getLogger().warn('localDataBackfillOnMiss: addToken non-zero exit', {
            ...localTokensBackfillMeta(),
            chain: chainStr,
            address,
            code,
          })
        }
      } catch (e) {
        getLogger().warn('localDataBackfillOnMiss: addToken spawn error', {
          ...localTokensBackfillMeta(),
          chain: chainStr,
          address,
          error: e instanceof Error ? e.message : String(e),
        })
      }
    }

    clearCaches()

    if (process.env.LOCAL_DATA_BACKFILL_CONSOLIDATE === '1' || process.env.LOCAL_DATA_BACKFILL_CONSOLIDATE === 'true') {
      const c = await runYarnScript('consolidate:unified-data-source', { stdio: 'pipe' })
      if (c === 0) {
        clearCaches()
        getLogger().info('localDataBackfillOnMiss: consolidate done', {
          pipelineScript: 'consolidate:unified-data-source',
        })
      } else {
        getLogger().warn('localDataBackfillOnMiss: consolidate failed', {
          pipelineScript: 'consolidate:unified-data-source',
          code: c,
        })
      }
    }
  } finally {
    flushing = false
    if (pendingKeys.size > 0) {
      scheduleFlush()
    }
  }
}

function scheduleFlush(): void {
  if (flushTimer != null) {
    return
  }
  flushTimer = setTimeout(() => {
    flushTimer = null
    void flushQueue()
  }, debounceMs())
}

/** EVM 合约地址、非 Solana；由 tokenBatch 在本地未命中且非原生时调用 */
export function scheduleLocalDataBackfillOnTokenMiss(chain: Chain, address: string | null | undefined): void {
  if (!isBackfillEnabled()) {
    return
  }
  if (AddressValidator.isSolana(chain)) {
    return
  }
  if (!address || typeof address !== 'string') {
    return
  }
  const trimmed = address.trim()
  if (!trimmed || trimmed.toLowerCase() === 'native') {
    return
  }
  const lower = trimmed.toLowerCase()
  if (!isEvmHexAddress(lower)) {
    return
  }

  const key = makeKey(chain, lower)
  if (pendingKeys.has(key)) {
    return
  }
  pendingKeys.add(key)
  scheduleFlush()
}
