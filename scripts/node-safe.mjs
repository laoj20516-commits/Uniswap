#!/usr/bin/env node

import fs from 'node:fs'
import path from 'node:path'
import { spawn } from 'node:child_process'

const PREFERRED_NODE_DIRS = [
  'D:\\tools\\node-v22.13.1-win-x64',
  'D:\\tools\\nodejs',
]

function prependPath(entries) {
  const delimiter = path.delimiter
  const current = process.env.PATH || ''
  const normalizedCurrent = current.toLowerCase()
  const missing = entries.filter((entry) => {
    if (!entry || !fs.existsSync(entry)) {
      return false
    }
    return !normalizedCurrent.includes(entry.toLowerCase())
  })
  if (missing.length > 0) {
    process.env.PATH = `${missing.join(delimiter)}${delimiter}${current}`
  }
}

function main() {
  const [, , ...args] = process.argv
  if (args.length === 0) {
    console.error('[node-safe] Usage: node scripts/node-safe.mjs <command> [...args]')
    process.exit(1)
  }

  prependPath(PREFERRED_NODE_DIRS)

  const child = spawn(args[0], args.slice(1), {
    stdio: 'inherit',
    shell: true,
    env: process.env,
  })

  child.on('exit', (code, signal) => {
    if (signal) {
      process.kill(process.pid, signal)
      return
    }
    process.exit(code ?? 0)
  })
}

main()
