/**
 * Pure protectionInfo synthesis for seed CLI (no localDataService / graphQLcache import).
 */
import type { FeeData, ProtectionInfo } from '../../types/dataSource.types.js'
import type { Chain } from '../../types/graphql.js'
import { ProtectionResult, SafetyLevel as SafetyLevelEnum } from '../../types/graphql.js'
import {
  getOfficialReferenceProtectionInfo,
  officialVerifiedDefaultBlockaidFees,
} from './officialProtectionReference.js'

function mapSafetyLevelToProtectionResult(
  safetyLevel: string | null | undefined,
  isSpam?: boolean | null,
): ProtectionResult {
  if (isSpam === true) {
    return ProtectionResult.Spam
  }
  const raw = safetyLevel != null ? String(safetyLevel).trim().toUpperCase() : ''
  if (raw === SafetyLevelEnum.Blocked || raw === 'BLOCKED') {
    return ProtectionResult.Malicious
  }
  if (raw === SafetyLevelEnum.StrongWarning || raw === 'STRONG_WARNING') {
    return ProtectionResult.Warning
  }
  if (raw === SafetyLevelEnum.MediumWarning || raw === 'MEDIUM_WARNING') {
    return ProtectionResult.Warning
  }
  if (raw === SafetyLevelEnum.Verified || raw === 'VERIFIED') {
    return ProtectionResult.Benign
  }
  return ProtectionResult.Unknown
}

function feeDataToBlockaidFees(
  feeData: FeeData | null | undefined,
): ProtectionInfo['blockaidFees'] {
  if (!feeData) {
    return undefined
  }
  const bpsToRatio = (bps: string | number | null | undefined): number | undefined => {
    if (bps == null || bps === '') {
      return undefined
    }
    const n = typeof bps === 'number' ? bps : parseFloat(String(bps))
    if (!Number.isFinite(n) || n < 0) {
      return undefined
    }
    return n / 10000
  }
  const buy = bpsToRatio(feeData.buyFeeBps)
  const sell = bpsToRatio(feeData.sellFeeBps)
  const transfer =
    feeData.feeTakenOnTransfer === true ? 1 : feeData.feeTakenOnTransfer === false ? 0 : undefined
  if (buy === undefined && sell === undefined && transfer === undefined) {
    return undefined
  }
  return {
    ...(buy !== undefined && { buy }),
    ...(sell !== undefined && { sell }),
    ...(transfer !== undefined && { transfer }),
  }
}

export function synthesizeProtectionForSeed(input: {
  chain: Chain
  address: string
  safetyLevel?: string | null
  isSpam?: boolean | null
  feeData?: FeeData | null
}): ProtectionInfo | null {
  const ref = getOfficialReferenceProtectionInfo(input.chain, input.address)
  if (ref) {
    return ref
  }

  if (input.safetyLevel == null && input.isSpam !== true) {
    return null
  }

  const result = mapSafetyLevelToProtectionResult(input.safetyLevel, input.isSpam)
  if (result === ProtectionResult.Unknown && input.safetyLevel == null && input.isSpam !== true) {
    return null
  }

  return {
    result: result as ProtectionInfo['result'],
    attackTypes: [],
    blockaidFees: feeDataToBlockaidFees(input.feeData) ?? officialVerifiedDefaultBlockaidFees(),
  }
}
