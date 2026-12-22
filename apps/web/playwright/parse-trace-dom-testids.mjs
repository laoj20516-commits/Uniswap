#!/usr/bin/env node
/**
 * Extract data-testid values from Playwright trace frame snapshots.
 *
 * Usage:
 *   node playwright/parse-trace-dom-testids.mjs <trace.zip|*.trace> [snapshotNameFilter] [preset]
 *   node playwright/parse-trace-dom-testids.mjs <trace> --compare leftSnapshot rightSnapshot
 *   node playwright/parse-trace-dom-testids.mjs <trace> --probes after@call@124
 *
 * preset: search (default) | wallet | all
 */
import { compareSnapshotTestIds, parseDomSnapshotHits, probeNamedSnapshot } from './trace-parse-lib.mjs'
import { readNdjsonLines, resolveTraceArtifacts } from './trace-parse-utils.mjs'

const args = process.argv.slice(2)
const compareIdx = args.indexOf('--compare')
const probesIdx = args.indexOf('--probes')

if (!args[0]) {
  console.error(
    'Usage: node playwright/parse-trace-dom-testids.mjs <trace.zip|*.trace> [snapshotNameFilter] [search|wallet|all]',
  )
  console.error('       node playwright/parse-trace-dom-testids.mjs <trace> --compare <leftSnapshot> <rightSnapshot>')
  console.error('       node playwright/parse-trace-dom-testids.mjs <trace> --probes <snapshotName>')
  process.exit(1)
}

const inputPath = args[0]
const artifacts = resolveTraceArtifacts(inputPath)

try {
  if (!artifacts.tracePath) {
    console.error('No .trace file found in input')
    process.exit(1)
  }
  const lines = readNdjsonLines(artifacts.tracePath)

  if (compareIdx >= 0) {
    const left = args[compareIdx + 1]
    const right = args[compareIdx + 2]
    if (!left || !right) {
      console.error('--compare requires two snapshot names')
      process.exit(1)
    }
    const result = compareSnapshotTestIds(lines, left, right)
    console.log(JSON.stringify(result, null, 2))
    process.exit(0)
  }

  if (probesIdx >= 0) {
    const snapshotName = args[probesIdx + 1]
    if (!snapshotName) {
      console.error('--probes requires a snapshot name (e.g. after@call@124)')
      process.exit(1)
    }
    const result = probeNamedSnapshot(lines, snapshotName)
    if (!result.found) {
      console.error('Snapshot not found:', snapshotName)
      process.exit(1)
    }
    console.log('snapshot:', result.snapshotName)
    for (const [key, found] of Object.entries(result.probes)) {
      console.log(`${key}: ${found ? 'FOUND' : 'NOT'}`)
    }
    for (const id of result.testIds) {
      console.log('testid:', id)
    }
    process.exit(0)
  }

  const snapshotNameFilter = args[1] && !args[1].startsWith('-') ? args[1] : ''
  const presetArg = args[snapshotNameFilter ? 2 : 1]
  const preset = presetArg === 'wallet' || presetArg === 'all' ? presetArg : 'search'
  const hits = parseDomSnapshotHits(lines, { snapshotNameFilter, preset, limit: 100 })

  for (const hit of hits) {
    const ids = preset === 'all' ? hit.testIds : hit.matchedTestIds
    if (ids.length) {
      console.log(hit.snapshotName, ids.join(', '))
    }
  }
} finally {
  artifacts.cleanup()
}
