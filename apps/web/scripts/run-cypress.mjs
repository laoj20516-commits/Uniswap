#!/usr/bin/env node
/** @deprecated Use `node cypress/scripts/run-cypress.mjs` — kept for external CI references. */
import { spawn } from 'node:child_process'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const target = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../cypress/scripts/run-cypress.mjs')
const child = spawn(process.execPath, [target, ...process.argv.slice(2)], {
  stdio: 'inherit',
  shell: false,
  env: process.env,
})
child.on('exit', (code, signal) => {
  if (signal) process.kill(process.pid, signal)
  else process.exit(code ?? 1)
})
