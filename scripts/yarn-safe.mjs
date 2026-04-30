#!/usr/bin/env node

import path from 'node:path'
import { spawn } from 'node:child_process'

const nodeSafeScript = path.resolve('scripts/node-safe.mjs')
const args = process.argv.slice(2)

const child = spawn(process.execPath, [nodeSafeScript, 'yarn', ...args], {
  stdio: 'inherit',
  env: process.env,
})

child.on('exit', (code, signal) => {
  if (signal) {
    process.kill(process.pid, signal)
    return
  }
  process.exit(code ?? 0)
})
