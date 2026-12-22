#!/usr/bin/env node
/**
 * Official local install monitor: full log on disk + progress lines on stdout.
 *
 * Replaces ad-hoc:
 *   yarn install 2>&1 | Tee-Object … | Select-String 'YN0066|…|Done|…'
 * which drops turbo prepare output (no YN* codes).
 *
 * Usage:
 *   yarn install:progress
 *   yarn install:progress --immutable
 *   node scripts/yarn-install-with-progress.cjs --log .tmp-yarn-install-out.txt
 *
 * Env:
 *   YARN_INSTALL_LOG — override log path (default .tmp-yarn-install-out.txt)
 */
'use strict'

const { spawn } = require('child_process')
const fs = require('fs')
const path = require('path')
const readline = require('readline')
const {
  INSTALL_PROGRESS_PATTERN_SOURCE,
  lineMatchesInstallProgress,
  formatInstallProgress,
} = require('./install-progress-pattern.cjs')

const REPO_ROOT = path.resolve(__dirname, '..')

function parseArgs(argv) {
  const yarnArgs = []
  let logPath = process.env.YARN_INSTALL_LOG || path.join(REPO_ROOT, '.tmp-yarn-install-out.txt')
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]
    if (a === '--log' && argv[i + 1]) {
      logPath = path.resolve(REPO_ROOT, argv[++i])
      continue
    }
    yarnArgs.push(a)
  }
  return { yarnArgs, logPath }
}

function main() {
  const { yarnArgs, logPath } = parseArgs(process.argv.slice(2))
  fs.mkdirSync(path.dirname(logPath), { recursive: true })
  const logStream = fs.createWriteStream(logPath, { flags: 'w' })

  process.stdout.write(
    `${formatInstallProgress('yarn-install', `start log=${path.relative(REPO_ROOT, logPath)}`)}\n`,
  )
  process.stdout.write(
    `${formatInstallProgress('yarn-install', `filter=/${INSTALL_PROGRESS_PATTERN_SOURCE}/i`)}\n`,
  )

  const child = spawn('yarn', ['install', ...yarnArgs], {
    cwd: REPO_ROOT,
    env: process.env,
    shell: true,
    stdio: ['inherit', 'pipe', 'pipe'],
  })

  const onLine = (line) => {
    logStream.write(`${line}\n`)
    if (lineMatchesInstallProgress(line)) {
      process.stdout.write(`${line}\n`)
    }
  }

  for (const stream of [child.stdout, child.stderr]) {
    const rl = readline.createInterface({ input: stream, crlfDelay: Infinity })
    rl.on('line', onLine)
  }

  child.on('error', (err) => {
    process.stderr.write(`${formatInstallProgress('yarn-install', `failed ${err.message}`)}\n`)
    logStream.end()
    process.exit(1)
  })

  child.on('close', (code) => {
    logStream.end()
    process.stdout.write(
      `${formatInstallProgress('yarn-install', `done exit=${code ?? 0} full_log=${path.relative(REPO_ROOT, logPath)}`)}\n`,
    )
    process.exit(code ?? 0)
  })
}

main()
