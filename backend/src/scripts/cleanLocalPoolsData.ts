import fs from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'

type LocalToken = {
  symbol?: string
  name?: string
}

type LocalPool = {
  id?: string
  chainId?: number
  address?: string
  token0?: LocalToken
  token1?: LocalToken
  totalValueLockedUSD?: unknown
  totalLiquidity?: unknown
}

function isUnknownTokenText(raw: string | undefined): boolean {
  if (!raw) {
    return false
  }
  const normalized = raw.trim().toLowerCase()
  return normalized === 'unknown' || normalized === 'unk' || normalized === 'n/a'
}

function numeric(value: unknown): number {
  if (typeof value === 'number') {
    return Number.isFinite(value) ? value : 0
  }
  if (typeof value === 'string') {
    const n = Number(value)
    return Number.isFinite(n) ? n : 0
  }
  if (value && typeof value === 'object' && 'value' in value) {
    return numeric((value as { value?: unknown }).value)
  }
  return 0
}

function shouldKeepPool(pool: LocalPool, minTvlUsd: number, maxTvlUsd: number): boolean {
  if (!pool?.id || !pool?.token0 || !pool?.token1) {
    return false
  }

  const token0Unknown = isUnknownTokenText(pool.token0.symbol) || isUnknownTokenText(pool.token0.name)
  const token1Unknown = isUnknownTokenText(pool.token1.symbol) || isUnknownTokenText(pool.token1.name)
  if (token0Unknown || token1Unknown) {
    return false
  }

  const tvlUsd = numeric(pool.totalValueLockedUSD ?? pool.totalLiquidity)
  if (minTvlUsd > 0 && tvlUsd < minTvlUsd) {
    return false
  }
  if (maxTvlUsd > 0 && tvlUsd > maxTvlUsd) {
    return false
  }
  return true
}

function main(): void {
  const __filename = fileURLToPath(import.meta.url)
  const __dirname = path.dirname(__filename)
  const webDir = path.join(__dirname, '..', 'web')
  const localPoolsPath = path.join(webDir, 'localPools.json')

  const minTvlUsd = Number(process.env.CLEAN_LOCAL_POOLS_MIN_TVL_USD ?? '1')
  const maxTvlUsd = Number(process.env.CLEAN_LOCAL_POOLS_MAX_TVL_USD ?? '10000000000000')

  const raw = fs.readFileSync(localPoolsPath, 'utf8')
  const parsed = JSON.parse(raw) as LocalPool[]
  if (!Array.isArray(parsed)) {
    throw new Error('localPools.json is not an array')
  }

  const backupPath = `${localPoolsPath}.bak.${Date.now()}`
  fs.copyFileSync(localPoolsPath, backupPath)

  const cleaned = parsed.filter((pool) => shouldKeepPool(pool, minTvlUsd, maxTvlUsd))
  fs.writeFileSync(localPoolsPath, `${JSON.stringify(cleaned, null, 2)}\n`, 'utf8')

  const removed = parsed.length - cleaned.length
  console.log(
    `[cleanLocalPoolsData] done: kept=${cleaned.length} removed=${removed} backup=${backupPath} minTvlUsd=${minTvlUsd} maxTvlUsd=${maxTvlUsd}`,
  )
}

main()

