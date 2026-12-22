/**
 * 认证请求 payload，与前端 data/types AuthData 对齐。
 * 用于从请求体或请求头解析 x-uni-address、x-uni-timestamp，供需要签名校验的接口使用。
 *
 * - x-uni-address: 钱包地址（viem Address）
 * - x-uni-timestamp: 时间戳（数字，毫秒）
 *
 * 通用环境变量布尔解析见 `backend/src/services/config/parseServiceEnvBool.ts`（与本模块无关）。
 */

import type { Address } from 'viem'

export type AuthData = {
  'x-uni-address': Address
  'x-uni-timestamp': number
}

/** 从 Express 请求中解析 AuthData：优先 body，其次 headers（小写 key） */
export function getAuthDataFromRequest(req: { body?: unknown; headers?: Record<string, string | string[] | undefined> }): AuthData | null {
  const body = req?.body
  const headers = req?.headers
  const fromBody =
    body && typeof body === 'object' && 'x-uni-address' in body && 'x-uni-timestamp' in body
      ? {
          'x-uni-address': (body as Record<string, unknown>)['x-uni-address'],
          'x-uni-timestamp': (body as Record<string, unknown>)['x-uni-timestamp'],
        }
      : null
  if (fromBody && typeof fromBody['x-uni-address'] === 'string' && typeof fromBody['x-uni-timestamp'] === 'number') {
    return fromBody as AuthData
  }
  const addr = headers?.['x-uni-address']
  const ts = headers?.['x-uni-timestamp']
  const address = typeof addr === 'string' ? addr : Array.isArray(addr) ? addr[0] : undefined
  const timestamp = typeof ts === 'string' ? parseInt(ts, 10) : Array.isArray(ts) ? parseInt(String(ts[0]), 10) : undefined
  if (address && typeof address === 'string' && /^0x[a-fA-F0-9]{40}$/.test(address) && typeof timestamp === 'number' && !isNaN(timestamp)) {
    return { 'x-uni-address': address as Address, 'x-uni-timestamp': timestamp }
  }
  return null
}

const DEFAULT_MAX_AGE_MS = 5 * 60 * 1000 // 5 分钟
/** Allow small client/server clock drift (production gateways typically tolerate modest future skew). */
const DEFAULT_FUTURE_SKEW_MS = 30 * 1000

/**
 * 校验 AuthData 时间戳是否在允许的时间窗内（防重放）。
 * @param auth 从 getAuthDataFromRequest 得到的对象
 * @param maxAgeMs 最大允许年龄（毫秒），默认 5 分钟
 * @returns 是否在有效期内
 */
export function validateAuthDataTimestamp(auth: AuthData, maxAgeMs: number = DEFAULT_MAX_AGE_MS): boolean {
  const now = Date.now()
  const age = now - auth['x-uni-timestamp']
  return age >= -DEFAULT_FUTURE_SKEW_MS && age <= maxAgeMs
}
