#!/usr/bin/env node
/**
 * Extract console errors/warnings from Playwright trace.
 * Usage: node playwright/parse-trace-console.mjs <trace.zip|*.trace> [--json]
 */
import { parseConsoleHits } from './trace-parse-lib.mjs'
import { readNdjsonLines, resolveTraceArtifacts } from './trace-parse-utils.mjs'

const args = process.argv.slice(2)
const jsonMode = args.includes('--json')
const inputPath = args.find((arg) => arg !== '--json')

if (!inputPath) {
  console.error('Usage: node playwright/parse-trace-console.mjs <trace.zip|*.trace> [--json]')
  process.exit(1)
}

const artifacts = resolveTraceArtifacts(inputPath)
try {
  if (!artifacts.tracePath) {
    console.error('No .trace file found in input')
    process.exit(1)
  }
  const hits = parseConsoleHits(readNdjsonLines(artifacts.tracePath))
  if (jsonMode) {
    process.stdout.write(`${JSON.stringify({ hits, total: hits.length }, null, 2)}\n`)
  } else {
    for (const hit of hits) {
      console.log(JSON.stringify(hit))
    }
    console.error('total hits', hits.length)
  }
} finally {
  artifacts.cleanup()
}
