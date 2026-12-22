#!/usr/bin/env node
/**
 * Unified offline Playwright trace failure report (console + network + DOM).
 *
 * Usage:
 *   node playwright/parse-trace-failure.mjs <trace.zip|*.trace|dir>
 *   node playwright/parse-trace-failure.mjs --json <input>
 */
import { buildTraceFailureReport } from './trace-parse-lib.mjs'
import { resolveTraceArtifacts } from './trace-parse-utils.mjs'

const args = process.argv.slice(2)
const jsonMode = args[0] === '--json'
const presetFlagIndex = args.findIndex((entry) => entry === '--preset')
const preset = presetFlagIndex >= 0 ? args[presetFlagIndex + 1] : 'swap'
const filteredArgs = args.filter((entry, index) => {
  if (entry === '--json') {
    return false
  }
  if (entry === '--preset') {
    return false
  }
  if (presetFlagIndex >= 0 && index === presetFlagIndex + 1) {
    return false
  }
  return true
})
const inputPath = jsonMode ? filteredArgs[0] : filteredArgs[0]

if (!inputPath) {
  console.error('Usage: node playwright/parse-trace-failure.mjs [--json] <trace.zip|*.trace|dir>')
  process.exit(1)
}

const artifacts = resolveTraceArtifacts(inputPath)

try {
  const report = buildTraceFailureReport({
    sourceLabel: artifacts.sourceLabel,
    tracePath: artifacts.tracePath,
    networkPath: artifacts.networkPath,
    preset,
  })

  if (jsonMode) {
    process.stdout.write(`${JSON.stringify(report, null, 2)}\n`)
    process.exit(0)
  }

  console.log('=== Playwright trace failure report ===')
  console.log('source:', report.source)
  console.log('trace:', report.tracePath ?? '(missing)')
  console.log('network:', report.networkPath ?? '(missing)')
  console.log('summary:', JSON.stringify(report.summary))
  console.log('preset:', report.preset)

  console.log('\n--- console (filtered) ---')
  for (const hit of report.console) {
    console.log(JSON.stringify(hit))
  }

  console.log('\n--- network (trading API / wallet RPC / GraphQL) ---')
  for (const hit of report.network) {
    console.log(JSON.stringify(hit))
  }

  console.log('\n--- DOM snapshots (swap / review testids) ---')
  for (const snap of report.domSnapshots) {
    console.log(snap.snapshotName, snap.matchedTestIds.join(', ') || '(no matches)')
  }

  console.log('\n--- last snapshot string probes ---')
  console.log('snapshot:', report.stringProbes.snapshotName)
  for (const [key, found] of Object.entries(report.stringProbes.probes)) {
    console.log(`  ${key}: ${found ? 'FOUND' : 'NOT'}`)
  }

  console.log('\n--- next steps ---')
  for (const cmd of report.recommendedCommands) {
    console.log(`  ${cmd}`)
  }
} finally {
  artifacts.cleanup()
}
