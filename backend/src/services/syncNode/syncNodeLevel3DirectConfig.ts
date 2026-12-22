import { getLogger } from '../../utils/logger.js'

/** Fixed-window caps for the Level 3 Direct4337 proxy (`/api/syncnode/level3/direct`). */
export interface SyncNodeLevel3DirectLimits {
  windowMs: number
  perIp: number
  /** Per controller *and* caller IP: a controller address is public, so a bucket by controller alone lets anyone drain it. */
  perController: number
  /** Across all callers: bounds sponsor reservations even when many fresh controllers are used. */
  global: number
}

export type SyncNodeLevel3DirectConfig = { enabled: false } | { enabled: true; limits: SyncNodeLevel3DirectLimits }

const DEFAULT_LIMITS: SyncNodeLevel3DirectLimits = { windowMs: 60 * 60 * 1000, perIp: 30, perController: 5, global: 200 }

type Env = Record<string, string | undefined>

function positiveInteger(env: Env, name: string, fallback: number): number | null {
  const raw = env[name]?.trim()
  if (!raw) {
    return fallback
  }
  if (!/^\d+$/.test(raw) || Number(raw) <= 0 || !Number.isSafeInteger(Number(raw))) {
    return null
  }
  return Number(raw)
}

/**
 * Third switch of the Level 3 Direct4337 path (after SyncNode's LEVEL3_DIRECT4337_ENABLED and the web
 * REACT_APP_SYNCNODE_LEVEL3_DIRECT flag). Off unless SYNCNODE_LEVEL3_DIRECT_ENABLED is exactly `true`;
 * any malformed limit keeps it off (logged), never half-enabled.
 */
export function readSyncNodeLevel3DirectConfig(env: Env = process.env): SyncNodeLevel3DirectConfig {
  const flag = env.SYNCNODE_LEVEL3_DIRECT_ENABLED?.trim()
  if (flag !== 'true') {
    if (flag !== undefined && flag !== '' && flag !== 'false') {
      getLogger().warn('SyncNode Level 3 direct proxy disabled: SYNCNODE_LEVEL3_DIRECT_ENABLED must be true or false')
    }
    return { enabled: false }
  }
  const windowMs = positiveInteger(env, 'SYNCNODE_LEVEL3_DIRECT_WINDOW_MS', DEFAULT_LIMITS.windowMs)
  const perIp = positiveInteger(env, 'SYNCNODE_LEVEL3_DIRECT_LIMIT_PER_IP', DEFAULT_LIMITS.perIp)
  const perController = positiveInteger(env, 'SYNCNODE_LEVEL3_DIRECT_LIMIT_PER_CONTROLLER', DEFAULT_LIMITS.perController)
  const global = positiveInteger(env, 'SYNCNODE_LEVEL3_DIRECT_LIMIT_GLOBAL', DEFAULT_LIMITS.global)
  if (windowMs === null || perIp === null || perController === null || global === null) {
    getLogger().warn('SyncNode Level 3 direct proxy disabled: a SYNCNODE_LEVEL3_DIRECT_* limit is not a positive integer')
    return { enabled: false }
  }
  return { enabled: true, limits: { windowMs, perIp, perController, global } }
}
