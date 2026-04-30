import type { LocalPoolDataSource } from '../types/dataSource.types.js'

export type PoolQualityGateConfig = {
  excludeUnknownTokenPools: boolean
  minTvlUsd: number
  maxTvlUsd: number
}

function parseEnvBool(raw: string | undefined, defaultValue: boolean): boolean {
  if (raw == null || raw.trim() === '') {
    return defaultValue
  }
  const v = raw.trim().toLowerCase()
  return v === '1' || v === 'true' || v === 'yes' || v === 'on'
}

function extractNumericValue(value: unknown): number {
  if (value === null || value === undefined || value === '') {
    return 0
  }
  if (typeof value === 'number') {
    return Number.isFinite(value) ? value : 0
  }
  if (typeof value === 'string') {
    const n = Number(value)
    return Number.isFinite(n) ? n : 0
  }
  if (typeof value === 'object' && value !== null && 'value' in value) {
    return extractNumericValue((value as { value: unknown }).value)
  }
  return 0
}

function isUnknownTokenText(raw: string | undefined): boolean {
  if (!raw) {
    return false
  }
  const normalized = raw.trim().toLowerCase()
  return normalized === 'unknown' || normalized === 'unk' || normalized === 'n/a'
}

export function loadPoolQualityGateConfigFromEnv(): PoolQualityGateConfig {
  const minTvlUsd = Number(process.env.LIST_POOLS_MIN_TVL_USD ?? '1')
  const maxTvlUsd = Number(process.env.LIST_POOLS_MAX_TVL_USD ?? '10000000000000')
  return {
    excludeUnknownTokenPools: parseEnvBool(process.env.LIST_POOLS_EXCLUDE_UNKNOWN_TOKEN_POOLS, true),
    minTvlUsd: Number.isFinite(minTvlUsd) ? minTvlUsd : 1,
    maxTvlUsd: Number.isFinite(maxTvlUsd) ? maxTvlUsd : 10_000_000_000_000,
  }
}

export function shouldKeepLocalPoolByQualityGate(
  pool: LocalPoolDataSource,
  config: PoolQualityGateConfig,
): boolean {
  if (config.excludeUnknownTokenPools) {
    const token0Unknown = isUnknownTokenText(pool.token0?.symbol) || isUnknownTokenText(pool.token0?.name)
    const token1Unknown = isUnknownTokenText(pool.token1?.symbol) || isUnknownTokenText(pool.token1?.name)
    if (token0Unknown || token1Unknown) {
      return false
    }
  }

  const tvlUsd = extractNumericValue(pool.totalValueLockedUSD || pool.totalLiquidity)
  if (config.minTvlUsd > 0 && tvlUsd < config.minTvlUsd) {
    return false
  }
  if (config.maxTvlUsd > 0 && tvlUsd > config.maxTvlUsd) {
    return false
  }
  return true
}

