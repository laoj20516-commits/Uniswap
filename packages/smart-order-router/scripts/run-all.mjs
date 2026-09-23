#!/usr/bin/env node
/**
 * Cross-platform equivalent of scripts/run-all.sh (no bash required).
 * Keep this file in sync with run-all.sh (same steps, env flags, exit rules).
 *
 * Integ shards (yarn integ-test:sharded → run-integ-shards.mjs):
 * - Most shards expect a specific chainId (e.g. mainnet = 1). Plain local Anvil defaults to 31337,
 *   so shards show SKIPPED_CHAIN_MISMATCH unless you use a matching RPC.
 * - For mainnet fork locally: set ANVIL_FORK_URL or ETH_RPC_URL / MAINNET_RPC_URL (see run-integ-shards.mjs),
 *   or point RPC_URL at an already-running fork / remote RPC.
 * - AUTO_ANVIL=0 disables auto-starting Anvil; INTEG_SHARDS_REQUIRE_RPC=1 makes missing RPC exit 1.
 * - RUN_INTEG_SHARDED=0 skips the integ step entirely.
 * - Optional: `packages/smart-order-router/.env` and `.env.local` (loaded by run-all / integ scripts).
 */
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

import { loadPackageEnv } from './load-package-env.mjs'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const ROOT_DIR = path.resolve(__dirname, '..')
loadPackageEnv(ROOT_DIR)

/** Same pattern as run-all.sh: date +"%Y%m%d-%H%M%S" (local time). */
function formatTimestampLocal() {
  const d = new Date()
  const pad = (n) => String(n).padStart(2, '0')
  return `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}`
}

const RUN_BUILD = process.env.RUN_BUILD !== '0'
const RUN_TYPECHECK = process.env.RUN_TYPECHECK !== '0'
const RUN_LINT = process.env.RUN_LINT !== '0'
const RUN_GENERATE_TYPES = process.env.RUN_GENERATE_TYPES !== '0'
const RUN_UNIT = process.env.RUN_UNIT !== '0'
const RUN_CLI_SMOKE = process.env.RUN_CLI_SMOKE !== '0'
const RUN_INTEG_SHARDED = process.env.RUN_INTEG_SHARDED !== '0'
const STOP_ON_FAIL = process.env.STOP_ON_FAIL === '1'
const CLI_SMOKE_COMMAND = process.env.CLI_SMOKE_COMMAND ?? 'node ./bin/cli --help'

const RESULTS_DIR = path.join(ROOT_DIR, '.tmp', 'run-all')
const TIMESTAMP = formatTimestampLocal()
const RUN_DIR = path.join(RESULTS_DIR, TIMESTAMP)
const LOG_DIR = path.join(RUN_DIR, 'logs')
const SUMMARY_TSV = path.join(RUN_DIR, 'summary.tsv')
const SUMMARY_MD = path.join(RUN_DIR, 'summary.md')

fs.mkdirSync(LOG_DIR, { recursive: true })

function stepStatus(exitCode) {
  if (exitCode === 0) return 'PASS'
  if (exitCode === 3) return 'SKIPPED'
  return 'FAIL'
}

/**
 * Human-facing run-all progress. Writes to stderr so Yarn / IDE “live” stdout (e.g. CR-based
 * progress on Windows) cannot splice into these lines and produce garbled output.
 */
function logNote(msg) {
  process.stderr.write(`${msg}\n`)
}

function runStep(name, enabled, cmd) {
  const logfile = path.join(LOG_DIR, `${name}.log`)
  if (!enabled) {
    fs.appendFileSync(
      SUMMARY_TSV,
      `${name}\tSKIPPED\t3\t${logfile.replace(/\\/g, '/')}\n`,
      'utf8',
    )
    logNote(`>>> [${name}] SKIPPED (disabled)`)
    fs.writeFileSync(logfile, 'Step disabled by env var.\n', 'utf8')
    return { exitCode: 0, earlyStop: false }
  }

  logNote(`>>> [${name}] RUNNING`)
  const shell = process.platform === 'win32'
  // Stream to logfile so long steps (integ-sharded) are visible while RUNNING — spawnSync
  // buffered until exit, which looked like a hang when AUTO_ANVIL retried for a long time.
  const out = fs.openSync(logfile, 'w')
  const result = spawnSync(cmd, {
    cwd: ROOT_DIR,
    shell,
    stdio: ['ignore', out, out],
    env: process.env,
  })
  try {
    fs.closeSync(out)
  } catch {
    /* ignore */
  }
  const exitCode = result.status ?? 1

  const status = stepStatus(exitCode)
  fs.appendFileSync(
    SUMMARY_TSV,
    `${name}\t${status}\t${exitCode}\t${logfile.replace(/\\/g, '/')}\n`,
    'utf8',
  )
  logNote(`    ${status} (exit=${exitCode})`)

  if (STOP_ON_FAIL && status === 'FAIL') {
    logNote(`Stopping early because STOP_ON_FAIL=1 and step [${name}] failed.`)
    return { exitCode: 99, earlyStop: true }
  }
  return { exitCode, earlyStop: false }
}

function parseTsvSummary() {
  const text = fs.readFileSync(SUMMARY_TSV, 'utf8')
  const lines = text.trim().split(/\r?\n/).slice(1)
  let pass = 0
  let fail = 0
  let skip = 0
  for (const line of lines) {
    const cols = line.split('\t')
    const st = cols[1]
    if (st === 'PASS') pass++
    else if (st === 'FAIL') fail++
    else if (st === 'SKIPPED') skip++
  }
  return { pass, fail, skip, total: lines.length }
}

fs.writeFileSync(SUMMARY_TSV, 'step\tstatus\texit_code\tlog\n', 'utf8')
logNote(`\nRun-all started. Output directory: ${RUN_DIR}`)

const steps = [
  ['build', RUN_BUILD, 'yarn build'],
  ['typecheck', RUN_TYPECHECK, 'yarn typecheck'],
  ['lint', RUN_LINT, 'yarn lint'],
  ['generate-types', RUN_GENERATE_TYPES, 'yarn generate-types'],
  ['unit-test', RUN_UNIT, 'yarn test'],
  ['cli-smoke', RUN_CLI_SMOKE, CLI_SMOKE_COMMAND],
  ['integ-sharded', RUN_INTEG_SHARDED, 'yarn integ-test:sharded'],
]

for (const [name, enabled, cmd] of steps) {
  const r = runStep(name, enabled, cmd)
  if (r.earlyStop) process.exit(1)
}

const { pass, fail, skip, total } = parseTsvSummary()
const tsvBody = fs.readFileSync(SUMMARY_TSV, 'utf8')
const rows = tsvBody
  .trim()
  .split(/\r?\n/)
  .slice(1)
  .map((line) => {
    const [step, status, exitCode, logPath] = line.split('\t')
    return `| ${step} | ${status} | ${exitCode} | \`${logPath}\` |`
  })
  .join('\n')

const md = `# Smart Order Router Run-All Summary

- Total steps: ${total}
- PASS: ${pass}
- FAIL: ${fail}
- SKIPPED: ${skip}

| Step | Status | Exit Code | Log |
| --- | --- | --- | --- |
${rows}
`
fs.writeFileSync(SUMMARY_MD, md, 'utf8')

logNote('')
logNote('Done.')
logNote(`TSV: ${SUMMARY_TSV}`)
logNote(`MD : ${SUMMARY_MD}`)

if (fail > 0) process.exit(1)
