#!/usr/bin/env node
/**
 * Wall-clock timeout wrapper (Windows-safe alternative to GNU `timeout` under MSYS).
 *
 * Usage: node scripts/run-with-timeout.cjs <seconds> <command> [args...]
 * Exit: command status, or 124 on wall-clock timeout (GNU timeout compatible).
 */
const { spawn } = require('child_process')

const sec = Number(process.argv[2])
const cmd = process.argv[3]
const args = process.argv.slice(4)

if (!Number.isFinite(sec) || sec <= 0 || !cmd) {
  console.error('Usage: node scripts/run-with-timeout.cjs <seconds> <command> [args...]')
  process.exit(2)
}

const child = spawn(cmd, args, {
  stdio: 'inherit',
  windowsHide: true,
  env: process.env,
})

let timedOut = false
const timer = setTimeout(() => {
  timedOut = true
  try {
    child.kill('SIGTERM')
  } catch {
    /* ignore */
  }
  setTimeout(() => {
    try {
      child.kill('SIGKILL')
    } catch {
      /* ignore */
    }
  }, 5000)
}, sec * 1000)

child.on('exit', (code, signal) => {
  clearTimeout(timer)
  if (timedOut) process.exit(124)
  if (signal) process.exit(1)
  process.exit(code == null ? 1 : code)
})

child.on('error', (err) => {
  clearTimeout(timer)
  console.error(err)
  process.exit(1)
})
