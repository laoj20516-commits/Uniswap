#!/usr/bin/env node

import fs from 'node:fs'
import path from 'node:path'
import { spawn, spawnSync } from 'node:child_process'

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

function commandAvailable(command) {
  const result = spawnSync(command, ['--version'], { stdio: 'ignore', shell: true })
  return result.status === 0
}

function ensureGitInPath() {
  if (commandAvailable('git')) {
    return
  }

  if (process.platform === 'win32') {
    prependPath([
      'C:\\Program Files\\Git\\cmd',
      'C:\\Program Files\\Git\\bin',
      'C:\\Program Files (x86)\\Git\\cmd',
      'C:\\Program Files (x86)\\Git\\bin',
    ])
  } else {
    prependPath(['/usr/local/bin', '/opt/homebrew/bin', '/usr/bin', '/bin'])
  }
}

function main() {
  const [, , ...args] = process.argv
  if (args.length === 0) {
    console.error('[dev-env] Usage: node scripts/dev-env.mjs <command> [...args]')
    process.exit(1)
  }

  ensureGitInPath()

  if (!commandAvailable('git')) {
    console.warn('[dev-env] Warning: git still not found in PATH; build metadata may fallback to "unknown".')
  }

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
