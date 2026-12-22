/**
 * Shared helpers: load tokenInfoFromRpc.json and detect placeholder metadata
 * so localTokens / add-token flows can align with on-chain (or cached RPC) truth.
 */

import fs from 'fs'
import path from 'path'
import { getBackendWebDir } from '../utils/runtimePaths.js'

export type TokenInfoRpcEntry = { decimals: number; symbol: string; name: string }

export function tokenInfoRpcKey(chainId: number, address: string): string {
  return `${chainId}_${(address || '').toLowerCase()}`
}

export function isPlaceholderSymbol(s: string | null | undefined): boolean {
  const t = (s ?? '').trim().toUpperCase()
  return t === '' || t === 'TOKEN' || t === 'UNKNOWN' || t === '???'
}

export function isPlaceholderName(n: string | null | undefined): boolean {
  const t = (n ?? '').trim()
  if (!t) {return true}
  if (/^unknown token$/i.test(t)) {return true}
  if (/^token\s+0x/i.test(t)) {return true}
  return false
}

export function isTrustworthyRpcSymbol(symbol: string | null | undefined): boolean {
  return !isPlaceholderSymbol(symbol)
}

export function isTrustworthyRpcName(name: string | null | undefined): boolean {
  return !isPlaceholderName(name)
}

let cachedMap: Record<string, TokenInfoRpcEntry> | null = null
let cachedMtimeMs = 0

/**
 * Load tokenInfoFromRpc.json (lazy, re-read if file mtime changed).
 */
export function loadTokenInfoFromRpcMap(): Record<string, TokenInfoRpcEntry> {
  const filePath = path.join(getBackendWebDir(), 'tokenInfoFromRpc.json')
  if (!fs.existsSync(filePath)) {
    cachedMap = {}
    cachedMtimeMs = 0
    return {}
  }
  try {
    const st = fs.statSync(filePath)
    if (cachedMap && st.mtimeMs === cachedMtimeMs) {
      return cachedMap
    }
    const raw = fs.readFileSync(filePath, 'utf-8')
    const parsed = JSON.parse(raw) as Record<string, TokenInfoRpcEntry>
    cachedMap = parsed && typeof parsed === 'object' ? parsed : {}
    cachedMtimeMs = st.mtimeMs
    return cachedMap
  } catch {
    cachedMap = {}
    cachedMtimeMs = 0
    return {}
  }
}

export function getTokenInfoFromRpcFile(chainId: number, address: string): TokenInfoRpcEntry | undefined {
  const key = tokenInfoRpcKey(chainId, address)
  const map = loadTokenInfoFromRpcMap()
  return map[key]
}
