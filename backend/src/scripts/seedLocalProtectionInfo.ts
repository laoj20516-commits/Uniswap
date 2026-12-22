/**
 * Seed localFeeData.json (+ optional localTokens.json) with official-shaped protectionInfo
 * without Blockaid API: bundled reference rows + safetyLevel/isSpam synthesis.
 *
 * Usage:
 *   yarn seed:local-protection-info
 *   yarn seed:local-protection-info --only-missing
 *   yarn seed:local-protection-info --patch-local-tokens
 *   yarn seed:local-protection-info --from-official-fixture
 */
process.env.DISABLE_GRAPHQL_CACHE_CLEANUP_ON_LOAD ??= '1'
process.env.BACKEND_CLI_QUIET_STARTUP ??= '1'

import fs from 'fs'
import path from 'path'
import { getBackendWebDir, getBackendRootDir } from '../utils/runtimePaths.js'
import { getLogger } from '../utils/logger.js'
import { getChainId } from '../constants/chainAddresses.js'
import { validateChain } from '../graphql/services/chainService.js'
import { validateChainFromChainIdSafe, isSupportedChainForLocalData } from '../graphql/utils/validation.js'
import type { Chain } from '../types/graphql.js'
import { GraphQLTypename } from '../types/graphql.js'
import type { LocalFeeDataSource, LocalTokenDataSource, ProtectionInfo } from '../types/dataSource.types.js'
import { synthesizeProtectionForSeed } from '../graphql/services/protectionInfoSeedSynthesis.js'

const WEB = getBackendWebDir()
const LOCAL_FEEDATA_PATH = path.join(WEB, 'localFeeData.json')
const LOCAL_TOKENS_PATH = path.join(WEB, 'localTokens.json')
const OFFICIAL_REFERENCE_FIXTURE = path.join(
  getBackendRootDir(),
  'scripts',
  'fixtures',
  'TokenProjects.mainnet-quick.official-reference.json',
)

function parseArgs(argv: string[]): {
  onlyMissing: boolean
  patchLocalTokens: boolean
  fromOfficialFixture: boolean
} {
  return {
    onlyMissing: argv.includes('--only-missing'),
    patchLocalTokens: argv.includes('--patch-local-tokens'),
    fromOfficialFixture: argv.includes('--from-official-fixture'),
  }
}

function loadJsonArray<T>(filePath: string): T[] {
  if (!fs.existsSync(filePath)) {
    return []
  }
  const raw = JSON.parse(fs.readFileSync(filePath, 'utf-8'))
  return Array.isArray(raw) ? raw : []
}

type FixtureProtectionRow = {
  chain: Chain
  chainId: number
  address: string
  protectionInfo: ProtectionInfo
  feeData?: { buyFeeBps?: string | null; sellFeeBps?: string | null }
}

function loadProtectionRowsFromOfficialFixture(): FixtureProtectionRow[] {
  const fixturePath = path.resolve(OFFICIAL_REFERENCE_FIXTURE)
  if (!fs.existsSync(fixturePath)) {
    return []
  }
  const json = JSON.parse(fs.readFileSync(fixturePath, 'utf-8'))
  const projects = Array.isArray(json?.data) ? json.data : []
  const out: FixtureProtectionRow[] = []
  for (const project of projects) {
    const tokens = Array.isArray(project?.tokens) ? project.tokens : []
    for (const token of tokens) {
      const pi = token?.protectionInfo
      if (!pi?.result || !token?.address || !token?.chain) {
        continue
      }
      let chain: Chain
      try {
        chain = validateChain(token.chain as Chain, 'chain')
      } catch {
        continue
      }
      if (!isSupportedChainForLocalData(chain)) {
        continue
      }
      const chainId = getChainId(chain)
      out.push({
        chain,
        chainId,
        address: String(token.address).toLowerCase(),
        protectionInfo: {
          result: String(pi.result).toUpperCase() as ProtectionInfo['result'],
          attackTypes: Array.isArray(pi.attackTypes) ? pi.attackTypes : [],
          blockaidFees: pi.blockaidFees ?? undefined,
          __typename: GraphQLTypename.ProtectionInfo,
        },
        feeData: token.feeData ?? undefined,
      })
    }
  }
  return out
}

function synthesizeProtectionForToken(token: LocalTokenDataSource): ProtectionInfo | null {
  const chainId =
    typeof token.chainId === 'number'
      ? token.chainId
      : token.chain
        ? Number.parseInt(String(token.chain), 10)
        : null
  const address = token.address?.toLowerCase()
  if (chainId == null || !address || !address.startsWith('0x')) {
    return null
  }
  const chain = validateChainFromChainIdSafe(chainId, 'chainId') ?? (token.chain as Chain)
  if (!chain || !isSupportedChainForLocalData(chain)) {
    return null
  }

  return synthesizeProtectionForSeed({
    chain,
    address,
    safetyLevel: token.project?.safetyLevel,
    isSpam: token.project?.isSpam,
    feeData: token.feeData ?? undefined,
  })
}

function mergeProtectionIntoFeeRow(
  row: LocalFeeDataSource,
  protectionInfo: ProtectionInfo,
  feeDataFromFixture?: { buyFeeBps?: string | null; sellFeeBps?: string | null },
): void {
  row.protectionInfo = protectionInfo
  row.protectionInfoSynthesizedAt = new Date().toISOString()
  if (feeDataFromFixture) {
    if (feeDataFromFixture.buyFeeBps !== undefined) {
      row.buyFeeBps = feeDataFromFixture.buyFeeBps
    }
    if (feeDataFromFixture.sellFeeBps !== undefined) {
      row.sellFeeBps = feeDataFromFixture.sellFeeBps
    }
  }
}

function upsertFeeRow(
  feeRows: LocalFeeDataSource[],
  feeMap: Map<string, LocalFeeDataSource>,
  chain: Chain,
  chainId: number,
  address: string,
): LocalFeeDataSource {
  const key = `${chainId}:${address.toLowerCase()}`
  let row = feeMap.get(key)
  if (!row) {
    const newRow: LocalFeeDataSource = {
      chain,
      chainId,
      address: address.toLowerCase(),
      id: key,
      sellFeeBps: null,
      buyFeeBps: null,
      feeTakenOnTransfer: null,
      externalTransferFailed: null,
      sellReverted: null,
      __typename: GraphQLTypename.FeeData,
    }
    feeRows.push(newRow)
    feeMap.set(key, newRow)
    row = newRow
  }
  return row
}

export async function seedLocalProtectionInfo(argv: string[] = process.argv.slice(2)): Promise<void> {
  const opts = parseArgs(argv)
  const feeRows = loadJsonArray<LocalFeeDataSource>(LOCAL_FEEDATA_PATH)
  const feeMap = new Map(feeRows.map((r) => [`${r.chainId}:${r.address?.toLowerCase()}`, r]))
  const tokens = loadJsonArray<LocalTokenDataSource>(LOCAL_TOKENS_PATH)

  let seeded = 0
  let skipped = 0

  const fixtureRows = opts.fromOfficialFixture ? loadProtectionRowsFromOfficialFixture() : []
  for (const row of fixtureRows) {
    const key = `${row.chainId}:${row.address}`
    const existing = feeMap.get(key)
    if (opts.onlyMissing && existing?.protectionInfo?.result != null) {
      skipped++
      continue
    }
    const feeRow = upsertFeeRow(feeRows, feeMap, row.chain, row.chainId, row.address)
    mergeProtectionIntoFeeRow(feeRow, row.protectionInfo, row.feeData)
    seeded++
  }

  for (const token of tokens) {
    const chainId =
      typeof token.chainId === 'number'
        ? token.chainId
        : token.chain
          ? Number.parseInt(String(token.chain), 10)
          : null
    const address = token.address?.toLowerCase()
    if (chainId == null || !address) {
      continue
    }
    const key = `${chainId}:${address}`
    const existing = feeMap.get(key)
    if (opts.onlyMissing && existing?.protectionInfo?.result != null) {
      skipped++
      continue
    }
    const protectionInfo = synthesizeProtectionForToken(token)
    if (!protectionInfo) {
      skipped++
      continue
    }
    const chain = validateChainFromChainIdSafe(chainId, 'chainId') ?? (token.chain as Chain)
    if (!chain) {
      continue
    }
    const feeRow = upsertFeeRow(feeRows, feeMap, chain, chainId, address)
    mergeProtectionIntoFeeRow(feeRow, protectionInfo)
    if (opts.patchLocalTokens) {
      token.protectionInfo = protectionInfo
    }
    seeded++
  }

  if (seeded > 0) {
    feeRows.sort((a, b) => (a.chainId !== b.chainId ? a.chainId - b.chainId : a.address.localeCompare(b.address)))
    fs.writeFileSync(LOCAL_FEEDATA_PATH, `${JSON.stringify(feeRows, null, 2)}\n`, 'utf-8')
    getLogger().info(`seedLocalProtectionInfo: wrote ${seeded} protectionInfo rows to localFeeData.json`)

    if (opts.patchLocalTokens && fs.existsSync(LOCAL_TOKENS_PATH)) {
      fs.writeFileSync(LOCAL_TOKENS_PATH, `${JSON.stringify(tokens, null, 2)}\n`, 'utf-8')
      getLogger().info('seedLocalProtectionInfo: patched localTokens.json protectionInfo')
    }
  }

  console.log(
    `\nLocal protection seed: seeded=${seeded} skipped=${skipped} fixtureRows=${fixtureRows.length}`,
  )
  console.log('Next: yarn consolidate:unified-data-source')
}

const isMain =
  process.argv[1]?.replace(/\\/g, '/').endsWith('seedLocalProtectionInfo.ts') ||
  process.argv[1]?.replace(/\\/g, '/').endsWith('seedLocalProtectionInfo.js')

if (isMain) {
  seedLocalProtectionInfo()
    .then(() => {
      process.exit(0)
    })
    .catch((e) => {
      console.error(e)
      process.exit(1)
    })
}
