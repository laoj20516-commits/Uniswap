/**
 * Official-aligned ProtectionInfo / blockaidFees for tokenProjects and local-first paths.
 *
 * Live gateway parity (compare-tokenProjects-official-vs-local.mjs):
 * - Nested Token.protectionInfo is populated only when (chain, address) matches a request
 *   contract with an explicit EVM address (native/null-address contracts → null for all nested tokens).
 * - Cross-chain bridged copies in the same project → protectionInfo: null.
 * - Eligible mainnet rows: result BENIGN + blockaidFees derived from feeData (often buy:0, sell:undefined, transfer:0).
 */
import { mapNativePlaceholderToAddress } from '../../constants/chainAddresses.js'
import type { BlockaidFees, FeeData, ProtectionInfo } from '../../types/dataSource.types.js'
import type { ContractInput } from '../../types/graphql.inputs.js'
import type { Chain, SafetyLevel } from '../../types/graphql.js'
import { ProtectionResult, SafetyLevel as SafetyLevelEnum } from '../../types/graphql.js'
import { validateChain } from './chainService.js'
import { getLocalFeeData, getLocalProtectionInfo } from './localDataService.js'
import {
  getOfficialReferenceProtectionInfo,
  officialVerifiedDefaultBlockaidFees,
} from './officialProtectionReference.js'
import { mapExternalResultToProtectionResult } from './protectionInfoService.js'

export function isLocalProtectionClosedLoopEnabled(): boolean {
  const raw = process.env.USE_LOCAL_ONLY
  return raw === 'true' || raw === '1'
}

export type LocalProtectionInfoInput = {
  chain: Chain
  address: string
  safetyLevel?: SafetyLevel | string | null
  isSpam?: boolean | null
  /** dataSource FeeData (local JSON); undefined = lookup via getLocalFeeData */
  feeData?: FeeData | null
  /** Explicit local protectionInfo; undefined = lookup via getLocalProtectionInfo */
  localProtectionInfo?: ProtectionInfo | null
}

function normalizeEvmAddress(chain: Chain, address: string | null | undefined): string {
  if (address == null || address === '') {
    return ''
  }
  try {
    return mapNativePlaceholderToAddress(address.trim(), chain).toLowerCase()
  } catch {
    return address.trim().toLowerCase()
  }
}

function normalizeContractAddress(chain: Chain, address: string | null | undefined): string | null {
  const normalized = normalizeEvmAddress(chain, address ?? undefined)
  if (!normalized || normalized === 'native') {
    return null
  }
  return normalized
}

/**
 * tokenProjects protection warmup / fast path: explicit contract match, or popular fallback (empty contracts)
 * with nested tokens that have an explicit address (gas-asset row parity with official gateway).
 */
export function shouldResolveTokenProjectsNestedProtectionInfo(
  contracts: readonly ContractInput[] | undefined,
  chain: Chain,
  address: string | null | undefined,
): boolean {
  if (tokenMatchesTokenProjectsProtectionContract(contracts, chain, address)) {
    return true
  }
  if (contracts && contracts.length === 0 && normalizeContractAddress(chain, address)) {
    return true
  }
  return false
}

/** Official tokenProjects: only explicit-address contracts on the same chain qualify. */
export function tokenMatchesTokenProjectsProtectionContract(
  contracts: readonly ContractInput[] | undefined,
  chain: Chain,
  address: string | null | undefined,
): boolean {
  if (!contracts?.length) {
    return false
  }
  const tokenAddress = normalizeContractAddress(chain, address)
  if (!tokenAddress) {
    return false
  }
  for (const contract of contracts) {
    if (!contract?.chain) {
      continue
    }
    let contractChain: Chain
    try {
      contractChain = validateChain(contract.chain as Chain, 'chain')
    } catch {
      continue
    }
    if (contractChain !== chain) {
      continue
    }
    const contractAddress = normalizeContractAddress(contractChain, contract.address)
    if (contractAddress && contractAddress === tokenAddress) {
      return true
    }
  }
  return false
}

export function feeDataToBlockaidFees(feeData: FeeData | null | undefined): BlockaidFees | null {
  if (!feeData) {
    return null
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
    return null
  }
  const result: BlockaidFees = {
    ...(buy !== undefined && { buy }),
    ...(sell !== undefined && { sell }),
    ...(transfer !== undefined && { transfer }),
  }
  return Object.keys(result).length > 0 ? result : null
}

/** Verified-token default aligned with bundled official reference fixture. */
export function officialBenignDefaultBlockaidFees(chain?: Chain, address?: string): BlockaidFees {
  if (chain && address) {
    const ref = getOfficialReferenceProtectionInfo(chain, address)
    if (ref?.blockaidFees) {
      return ref.blockaidFees
    }
  }
  return officialVerifiedDefaultBlockaidFees()
}

function mapSafetyLevelToProtectionResult(
  safetyLevel: SafetyLevel | string | null | undefined,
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
  return mapExternalResultToProtectionResult(raw, false)
}

function normalizeLocalProtectionInfo(info: ProtectionInfo): ProtectionInfo {
  const resultRaw =
    info.result != null ? String(info.result).toUpperCase() : ProtectionResult.Unknown
  return {
    result: resultRaw as ProtectionInfo['result'],
    attackTypes: Array.isArray(info.attackTypes) ? info.attackTypes : [],
    blockaidFees: info.blockaidFees ?? undefined,
  }
}

/**
 * Build ProtectionInfo from local JSON (Blockaid scan / unified) + project safetyLevel + feeData.
 * Priority: explicit localProtectionInfo → getLocalProtectionInfo → synthesize from safetyLevel + fees.
 */
export function buildProtectionInfoFromLocalSources(
  input: LocalProtectionInfoInput,
): ProtectionInfo | null {
  const stored =
    input.localProtectionInfo !== undefined && input.localProtectionInfo !== null
      ? input.localProtectionInfo
      : getLocalProtectionInfo(input.chain, input.address)
  if (stored) {
    return normalizeLocalProtectionInfo(stored)
  }

  const officialRef = getOfficialReferenceProtectionInfo(input.chain, input.address)
  if (officialRef) {
    return normalizeLocalProtectionInfo(officialRef)
  }

  const feeData =
    input.feeData !== undefined ? input.feeData : getLocalFeeData(input.chain, input.address)
  const blockaidFees =
    feeDataToBlockaidFees(feeData ?? undefined) ??
    officialBenignDefaultBlockaidFees(input.chain, input.address)
  const result = mapSafetyLevelToProtectionResult(input.safetyLevel, input.isSpam)

  if (
    result === ProtectionResult.Unknown &&
    input.safetyLevel == null &&
    input.isSpam !== true &&
    !feeData
  ) {
    return null
  }

  return {
    result: result as ProtectionInfo['result'],
    attackTypes: [],
    blockaidFees,
  }
}
