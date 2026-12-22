/**
 * Normalize Blockaid v0/token/scan JSON into local FeeData + ProtectionInfo (GraphQL-aligned).
 * Fee bps via feeDataExternalAdapter; protection result/fees/attack types for local JSON + resolvers.
 */
import { GraphQLTypename } from '../../types/graphql.js'
import type { FeeData, ProtectionInfo, BlockaidFees, ProtectionAttackType } from '../../types/dataSource.types.js'
import { normalizeExternalFeePayload } from '../../graphql/services/feeDataExternalAdapter.js'
import { mapExternalResultToProtectionResult } from '../../graphql/services/protectionInfoService.js'

const VALID_ATTACK_TYPES = new Set<string>([
  'UNKNOWN',
  'METADATA',
  'INORGANIC_VOLUME',
  'AIRDROP_PATTERN',
  'DYNAMIC_ANALYSIS',
  'STATIC_CODE_SIGNATURE',
  'KNOWN_MALICIOUS',
  'IMPERSONATOR',
  'UNSTABLE_TOKEN_PRICE',
  'RUGPULL',
  'HIGH_FEES',
  'HONEYPOT',
])

function parseRatio(value: unknown): number | undefined {
  if (value === null || value === undefined || value === '') {
    return undefined
  }
  const n = typeof value === 'number' ? value : parseFloat(String(value))
  if (!Number.isFinite(n) || n < 0) {
    return undefined
  }
  if (n <= 1) {
    return n
  }
  if (n <= 10000) {
    return n / 10000
  }
  return undefined
}

function extractBlockaidFeesBlock(raw: Record<string, unknown>): BlockaidFees | undefined {
  const fees = (raw.fees ?? raw.blockaidFees) as Record<string, unknown> | undefined
  if (!fees || typeof fees !== 'object') {
    return undefined
  }
  const buy = parseRatio(fees.buy ?? fees.buyFee)
  const sell = parseRatio(fees.sell ?? fees.sellFee)
  const transfer = parseRatio(fees.transfer)
  const out: BlockaidFees = {
    ...(buy !== undefined && { buy }),
    ...(sell !== undefined && { sell }),
    ...(transfer !== undefined && { transfer }),
    __typename: GraphQLTypename.BlockaidFees,
  }
  return buy !== undefined || sell !== undefined || transfer !== undefined ? out : undefined
}

function mapFeaturesToAttackTypes(raw: unknown): ProtectionAttackType[] {
  if (!Array.isArray(raw)) {
    return []
  }
  return raw
    .map((s) => String(s).trim().toUpperCase().replace(/-/g, '_'))
    .filter((s) => VALID_ATTACK_TYPES.has(s))
    .slice(0, 10) as ProtectionAttackType[]
}

function extractProtectionResult(raw: Record<string, unknown>): ProtectionInfo['result'] | undefined {
  const hasResultSignal =
    raw.result_type != null ||
    raw.resultType != null ||
    raw.classification != null ||
    raw.result != null ||
    raw.verdict != null ||
    raw.risk != null ||
    raw.status != null ||
    raw.is_spam === true ||
    raw.isSpam === true

  if (!hasResultSignal) {
    return undefined
  }

  const resultRaw =
    raw.result_type ??
    raw.resultType ??
    raw.classification ??
    raw.result ??
    raw.verdict ??
    raw.risk ??
    raw.status
  const isSpam = raw.is_spam === true || raw.isSpam === true || String(resultRaw).toLowerCase() === 'spam'
  const mapped = mapExternalResultToProtectionResult(
    resultRaw as string | number | null | undefined,
    isSpam,
  )
  return mapped as ProtectionInfo['result']
}

export type BlockaidScanNormalized = {
  feeData: FeeData | null
  protectionInfo: ProtectionInfo | null
}

/**
 * Parse Blockaid token scan (or adapter-wrapped) payload into fee + protection rows for local JSON.
 */
export function normalizeBlockaidScanPayload(raw: unknown): BlockaidScanNormalized | null {
  if (raw === null || raw === undefined || typeof raw !== 'object') {
    return null
  }

  const feeData = normalizeExternalFeePayload(raw)
  const root = raw as Record<string, unknown>
  const nested: Record<string, unknown>[] = [root]
  for (const key of ['data', 'result', 'response'] as const) {
    const v = root[key]
    if (v && typeof v === 'object' && !Array.isArray(v)) {
      nested.push(v as Record<string, unknown>)
    }
  }

  let blockaidFees: BlockaidFees | undefined
  let result: ProtectionInfo['result'] | undefined
  let attackTypes: ProtectionAttackType[] = []

  for (const c of nested) {
    if (!blockaidFees) {
      blockaidFees = extractBlockaidFeesBlock(c)
    }
    if (!result) {
      result = extractProtectionResult(c)
    }
    if (attackTypes.length === 0) {
      attackTypes = mapFeaturesToAttackTypes(
        c.attack_types ?? c.attackTypes ?? c.features ?? c.reasons,
      )
    }
  }

  if (!feeData && !blockaidFees && !result && attackTypes.length === 0) {
    return null
  }

  const protectionInfo: ProtectionInfo = {
    result: result ?? 'UNKNOWN',
    attackTypes,
    ...(blockaidFees ? { blockaidFees } : {}),
    __typename: GraphQLTypename.ProtectionInfo,
  }

  return {
    feeData,
    protectionInfo,
  }
}
