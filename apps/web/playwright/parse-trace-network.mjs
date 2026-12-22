#!/usr/bin/env node
/**
 * GraphQL / Connect Search network timeline from Playwright trace.
 * Usage: node playwright/parse-trace-network.mjs <trace.zip|*.network> [--json]
 */
import { parseNetworkHits } from './trace-parse-lib.mjs'
import { readNdjsonLines, resolveTraceArtifacts } from './trace-parse-utils.mjs'

const args = process.argv.slice(2)
const jsonMode = args.includes('--json')
const inputPath = args.find((arg) => arg !== '--json')

if (!inputPath) {
  console.error('Usage: node playwright/parse-trace-network.mjs <trace.zip|*.network> [--json]')
  process.exit(1)
}

const artifacts = resolveTraceArtifacts(inputPath)
try {
  if (!artifacts.networkPath) {
    console.error('No .network file found in input')
    process.exit(1)
  }
  const hits = parseNetworkHits(readNdjsonLines(artifacts.networkPath))
  if (jsonMode) {
    process.stdout.write(`${JSON.stringify({ hits, total: hits.length }, null, 2)}\n`)
  } else {
    console.log('network events', hits.length)
    hits.forEach((hit, index) => {
      console.log(index + 1, JSON.stringify(hit))
    })
  }
} finally {
  artifacts.cleanup()
}
