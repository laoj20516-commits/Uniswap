/**
 * Shared Playwright trace parsers (console, network, DOM snapshots).
 */
import { readNdjsonLines } from './trace-parse-utils.mjs'

/** @typedef {{ t: number; type: string; text: string; loc: string | undefined }} ConsoleHit */
/** @typedef {{ t: number; kind: 'graphql' | 'connect'; url: string; method: string; status: number | undefined; operation: string; searchQuery: string | undefined; bodyLen: number | undefined }} NetworkHit */
/** @typedef {{ snapshotName: string; testIds: string[]; matchedTestIds: string[] }} DomSnapshotHit */

/** @typedef {'search' | 'wallet' | 'all'} TraceDomPreset */

/**
 * Single source of truth for Playwright trace DOM forensics (testid filters + HTML string probes).
 * Aligns with production TestID prefixes: searchbar, token-option, wallet/connect flows.
 */
export const TRACE_DOM_PRESETS = {
  search: {
    testIdTokens: ['searchbar', 'token-option', 'token-row', 'dropdown', 'choose-input'],
    /** Covers every `testIdTokens` entry (see trace-parse-lib.test.cjs parity check). */
    testIdPattern: /searchbar|token-option|token-row|dropdown|choose-input/i,
    stringProbes: [
      'noneFound',
      'No tokens',
      'No results',
      'searchbar-token',
      'searchbar-dropdown',
      'SearchBarDropdown',
      'token-option',
      'Skeleton',
      'Recently',
    ],
  },
  wallet: {
    testIdTokens: ['connect', 'web3', 'wallet', 'swap'],
    testIdPattern: /connect|web3|wallet|swap/i,
    stringProbes: ['Connect wallet'],
  },
  swap: {
    testIdTokens: [
      'review-swap',
      'swap',
      'pending-modal',
      'confirmation-close',
      'amount-input',
      'choose-input',
    ],
    testIdPattern: /review-swap|swap|pending-modal|confirmation-close|amount-input|choose-input/i,
    stringProbes: [
      'Swap success!',
      'Swap submitted',
      'Swap pending',
      'Approval pending',
      'pending-modal-failure-icon',
      'SWAP_ONCHAIN_FAILED',
      'SWAP_REVIEW_CTA_UNAVAILABLE',
      'Swap form Review CTA did not become actionable',
      'V3TooLittleReceived',
      '0x39d35496',
      'Onchain swap transaction failed',
    ],
  },
}

/** Default failure-report string probes (search picker / dropdown). */
export const DEFAULT_STRING_PROBES = TRACE_DOM_PRESETS.search.stringProbes

const DEFAULT_CONSOLE_PATTERN = /504|api\/rpc|api\/trading|connect|Connect|mock|Failed|error|GraphQL|SearchTokens|SWAP_ONCHAIN|swap transaction failed/i

/** Swap E2E pipeline: quote → swap → wallet RPC proxy. */
const DEFAULT_SWAP_NETWORK_PATTERN = /\/api\/trading\/|\/v1\/quote|\/v1\/swap|\/api\/rpc|graphql/i

/**
 * @param {TraceDomPreset} [preset]
 * @returns {RegExp}
 */
export function resolveDomPresetPattern(preset = 'search') {
  if (preset === 'all') {
    return /.*/
  }
  const pattern = TRACE_DOM_PRESETS[preset]?.testIdPattern
  if (!pattern) {
    throw new Error(`[trace-parse-lib] Unknown DOM preset: ${preset}`)
  }
  return pattern
}

/**
 * @param {TraceDomPreset} [preset]
 * @returns {string[]}
 */
export function resolveDomPresetStringProbes(preset = 'search') {
  if (preset === 'all') {
    return [...TRACE_DOM_PRESETS.search.stringProbes, ...TRACE_DOM_PRESETS.wallet.stringProbes]
  }
  return TRACE_DOM_PRESETS[preset]?.stringProbes ?? TRACE_DOM_PRESETS.search.stringProbes
}

/**
 * @param {string[]} lines
 * @param {{ limit?: number; pattern?: RegExp }} [options]
 * @returns {ConsoleHit[]}
 */
export function parseConsoleHits(lines, options = {}) {
  const pattern = options.pattern ?? DEFAULT_CONSOLE_PATTERN
  const limit = options.limit ?? 50
  /** @type {ConsoleHit[]} */
  const hits = []

  for (const line of lines) {
    try {
      const o = JSON.parse(line)
      if (o.type !== 'console') {
        continue
      }
      const text = o.text ?? ''
      if (!pattern.test(text)) {
        continue
      }
      hits.push({
        t: o.time ?? 0,
        type: o.messageType ?? '',
        text: text.slice(0, 320),
        loc: o.location?.url,
      })
    } catch {
      // ignore malformed lines
    }
  }

  hits.sort((a, b) => a.t - b.t)
  return hits.slice(0, limit)
}

/**
 * @param {unknown} body
 * @returns {{ operation: string; searchQuery: string | undefined }}
 */
function parseJsonRpcPostBody(body) {
  if (typeof body !== 'object' || body === null) {
    return { operation: '', searchQuery: undefined, rpcMethod: undefined }
  }
  const record = /** @type {Record<string, unknown>} */ (body)
  const operation = typeof record.operationName === 'string' ? record.operationName : ''
  const variables =
    typeof record.variables === 'object' && record.variables !== null
      ? /** @type {Record<string, unknown>} */ (record.variables)
      : {}
  const searchQuery = typeof variables.searchQuery === 'string' ? variables.searchQuery : undefined
  const rpcMethod = typeof record.method === 'string' ? record.method : undefined
  return { operation, searchQuery, rpcMethod }
}

/**
 * @param {string[]} lines
 * @param {{ urlPattern?: RegExp }} [options]
 * @returns {NetworkHit[]}
 */
export function parseNetworkHits(lines, options = {}) {
  const urlPattern = options.urlPattern ?? /graphql|\/v2\/search\.|SearchService|connect/i
  /** @type {NetworkHit[]} */
  const hits = []

  for (const line of lines) {
    try {
      const o = JSON.parse(line)
      const snapshot = o.snapshot ?? o
      const req = snapshot.request ?? {}
      const url = typeof req.url === 'string' ? req.url : ''
      if (!urlPattern.test(url)) {
        continue
      }
      const method = typeof req.method === 'string' ? req.method : ''
      const postData = typeof req.postData === 'string' ? req.postData : ''
      let operation = ''
      let searchQuery
      let rpcMethod
      try {
        const parsed = parseJsonRpcPostBody(JSON.parse(postData))
        operation = parsed.operation || parsed.rpcMethod || ''
        searchQuery = parsed.searchQuery
        rpcMethod = parsed.rpcMethod
      } catch {
        if (url.includes('SearchService')) {
          operation = 'SearchTokens(connect)'
        }
      }
      let kind = 'connect'
      if (/graphql/i.test(url)) {
        kind = 'graphql'
      } else if (/\/api\/trading\/|\/v1\/(quote|swap)/i.test(url)) {
        kind = 'trading-api'
      } else if (/\/api\/rpc/i.test(url)) {
        kind = 'wallet-rpc'
      }
      hits.push({
        t: snapshot._monotonicTime ?? 0,
        kind,
        url,
        method,
        status: snapshot.response?.status,
        operation: operation || rpcMethod || '',
        searchQuery,
        bodyLen: snapshot.response?.content?.size,
      })
    } catch {
      // ignore malformed lines
    }
  }

  hits.sort((a, b) => a.t - b.t)
  return hits
}

/**
 * @param {string} htmlJson JSON-stringified snapshot HTML (Playwright trace format).
 * @returns {string[]}
 */
function extractTestIds(htmlJson) {
  const ids = new Set()
  for (const match of htmlJson.matchAll(/data-testid=\\"([^\\"]+)\\"/g)) {
    ids.add(match[1])
  }
  for (const match of htmlJson.matchAll(/data-testid="([^"]+)"/g)) {
    ids.add(match[1])
  }
  return [...ids]
}

/**
 * @param {string[]} lines
 * @param {{
 *   snapshotNameFilter?: string
 *   testIdPattern?: RegExp
 *   preset?: TraceDomPreset
 *   limit?: number
 * }} [options]
 * @returns {DomSnapshotHit[]}
 */
export function parseDomSnapshotHits(lines, options = {}) {
  const snapshotNameFilter = options.snapshotNameFilter ?? ''
  const limit = options.limit ?? 20
  const preset = options.preset ?? 'search'
  const testIdPattern = options.testIdPattern ?? resolveDomPresetPattern(preset)

  /** @type {DomSnapshotHit[]} */
  const hits = []

  for (const line of lines) {
    if (!line.includes('"type":"frame-snapshot"')) {
      continue
    }
    try {
      const o = JSON.parse(line)
      const name = o.snapshot?.snapshotName ?? ''
      if (snapshotNameFilter && !name.includes(snapshotNameFilter)) {
        continue
      }
      const html = JSON.stringify(o.snapshot?.html ?? '')
      const testIds = [...new Set(extractTestIds(html))]
      const matchedTestIds = testIds.filter((id) => testIdPattern.test(id))
      if (matchedTestIds.length === 0 && preset !== 'all') {
        continue
      }
      hits.push({ snapshotName: name, testIds, matchedTestIds })
    } catch {
      // ignore malformed lines
    }
  }

  return hits.slice(-limit)
}

/**
 * Compare two named snapshots for testid set differences.
 * @param {string[]} lines
 * @param {string} leftName
 * @param {string} rightName
 * @param {RegExp} [testIdPattern]
 */
export function compareSnapshotTestIds(
  lines,
  leftName,
  rightName,
  testIdPattern = resolveDomPresetPattern('search'),
) {
  /** @type {Record<string, string[]>} */
  const byName = {}

  for (const line of lines) {
    if (!line.includes('"type":"frame-snapshot"')) {
      continue
    }
    try {
      const o = JSON.parse(line)
      const name = o.snapshot?.snapshotName ?? ''
      if (name !== leftName && name !== rightName) {
        continue
      }
      const html = JSON.stringify(o.snapshot?.html ?? '')
      byName[name] = [...new Set(extractTestIds(html).filter((id) => testIdPattern.test(id)))]
    } catch {
      // ignore
    }
  }

  return {
    left: { name: leftName, testIds: byName[leftName] ?? [] },
    right: { name: rightName, testIds: byName[rightName] ?? [] },
  }
}

/**
 * @param {string[]} lines
 * @param {string[]} probes
 */
export function probeSnapshotStrings(lines, probes = DEFAULT_STRING_PROBES) {
  const last = [...lines].reverse().find((line) => line.includes('"type":"frame-snapshot"'))
  if (!last) {
    return { snapshotName: null, probes: {} }
  }
  const o = JSON.parse(last)
  const html = JSON.stringify(o.snapshot?.html ?? '')
  /** @type {Record<string, boolean>} */
  const result = {}
  for (const probe of probes) {
    result[probe] = html.includes(probe)
  }
  return { snapshotName: o.snapshot?.snapshotName ?? null, probes: result }
}

/**
 * String probes + filtered testids for a named frame snapshot (searchbar/dropdown debugging).
 * @param {string[]} lines
 * @param {string} snapshotName
 * @param {{ probes?: string[]; testIdPattern?: RegExp; preset?: TraceDomPreset }} [options]
 */
export function probeNamedSnapshot(lines, snapshotName, options = {}) {
  const preset = options.preset ?? 'search'
  const probes = options.probes ?? resolveDomPresetStringProbes(preset)
  const testIdPattern = options.testIdPattern ?? resolveDomPresetPattern(preset)
  const line = lines.find((entry) => {
    if (!entry.includes('"type":"frame-snapshot"')) {
      return false
    }
    try {
      const o = JSON.parse(entry)
      return (o.snapshot?.snapshotName ?? '') === snapshotName
    } catch {
      return false
    }
  })

  if (!line) {
    return { snapshotName, found: false, probes: {}, testIds: [] }
  }

  const o = JSON.parse(line)
  const html = JSON.stringify(o.snapshot?.html ?? '')
  /** @type {Record<string, boolean>} */
  const probeResult = {}
  for (const probe of probes) {
    probeResult[probe] = html.includes(probe)
  }
  const testIds = extractTestIds(html)
    .filter((id) => testIdPattern.test(id))
    .sort()

  return { snapshotName, found: true, probes: probeResult, testIds }
}

/**
 * @param {{
 *   sourceLabel: string
 *   tracePath: string | null
 *   networkPath: string | null
 *   snapshotNameFilter?: string
 * }} input
 */
export function buildTraceFailureReport(input) {
  const traceLines = input.tracePath ? readNdjsonLines(input.tracePath) : []
  const networkLines = input.networkPath ? readNdjsonLines(input.networkPath) : []
  const preset = input.preset ?? 'swap'
  const urlPattern = input.networkUrlPattern ?? (preset === 'search' ? undefined : DEFAULT_SWAP_NETWORK_PATTERN)

  const consoleHits = parseConsoleHits(traceLines)
  const networkHits = parseNetworkHits(networkLines, urlPattern ? { urlPattern } : {})
  const domSnapshots = parseDomSnapshotHits(traceLines, {
    snapshotNameFilter: input.snapshotNameFilter,
    preset,
    limit: 8,
  })
  const stringProbes = probeSnapshotStrings(traceLines, resolveDomPresetStringProbes(preset))

  return {
    source: input.sourceLabel,
    tracePath: input.tracePath,
    networkPath: input.networkPath,
    preset,
    summary: {
      consoleHitCount: consoleHits.length,
      networkHitCount: networkHits.length,
      domSnapshotCount: domSnapshots.length,
      lastSnapshotName: stringProbes.snapshotName,
      tradingApiHits: networkHits.filter((hit) => hit.kind === 'trading-api').length,
      walletRpcHits: networkHits.filter((hit) => hit.kind === 'wallet-rpc').length,
    },
    console: consoleHits,
    network: networkHits,
    domSnapshots,
    stringProbes,
    recommendedCommands: [
      'npx playwright show-trace <trace.zip>',
      'yarn workspace @uniswap/interface playwright:diagnose:traces',
      'yarn workspace @uniswap/interface playwright:diagnose:stack',
    ],
  }
}
