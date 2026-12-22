#!/usr/bin/env node
/**
 * Root postinstall: run `turbo run prepare` the production-log-friendly way.
 *
 * - `--ui=stream --log-order=stream`: official Turbo flags for CI / pipes / Tee
 *   (TUI does not surface progress under PowerShell Select-String filters).
 * - Emits `[install-progress] phase=…` banners matching install-progress-pattern.cjs.
 */
'use strict'

const { spawnSync } = require('child_process')
const path = require('path')
const { formatInstallProgress } = require('./install-progress-pattern.cjs')

const REPO_ROOT = path.resolve(__dirname, '..')

function logPhase(phase, detail) {
  process.stdout.write(`${formatInstallProgress(phase, detail)}\n`)
}

function main() {
  logPhase('turbo-prepare', 'start')
  const turboBin = path.join(REPO_ROOT, 'node_modules', 'turbo', 'bin', 'turbo')
  const args = [
    'run',
    'prepare',
    '--ui=stream',
    '--log-order=stream',
    '--output-logs=new-only',
  ]
  const r = spawnSync(process.execPath, [turboBin, ...args], {
    cwd: REPO_ROOT,
    env: {
      ...process.env,
      // Reinforce stream UI even if a parent set TURBO_UI=tui
      TURBO_UI: 'stream',
    },
    stdio: 'inherit',
    shell: false,
  })
  if (r.error) {
    logPhase('turbo-prepare', `failed ${r.error.message}`)
    process.exit(1)
  }
  if (r.status !== 0) {
    logPhase('turbo-prepare', `failed exit=${r.status ?? 1}`)
    process.exit(r.status ?? 1)
  }
  logPhase('turbo-prepare', 'done')
}

main()
