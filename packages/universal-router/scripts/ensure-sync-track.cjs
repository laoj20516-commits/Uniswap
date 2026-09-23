#!/usr/bin/env node
const { ensureTrack } = require('./ur-sync-track.cjs')

const required = process.argv[2]
const strict = process.argv.includes('--strict')
const autoSync = process.argv.includes('--auto-sync')

if (required !== 'mainnet' && required !== 'upstream') {
  console.error('Usage: node scripts/ensure-sync-track.cjs <mainnet|upstream> [--strict] [--auto-sync]')
  process.exit(1)
}

ensureTrack(required, { strict, autoSync })
