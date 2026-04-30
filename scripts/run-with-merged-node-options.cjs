#!/usr/bin/env node
/**
 * Merge extra Node flags into `process.env.NODE_OPTIONS` before spawning a child.
 *
 * Why: `cross-env NODE_OPTIONS=--foo bar` replaces the caller's NODE_OPTIONS, so
 * flags like `--trace-deprecation` from the shell never reach the child. This
 * helper prepends/appends while preserving existing options.
 *
 * Usage (from apps/web, cwd = apps/web):
 *   node ../../scripts/run-with-merged-node-options.cjs "--max-old-space-size=8192" -- craco test ...
 *   node ../../scripts/run-with-merged-node-options.cjs "--no-deprecation --max-old-space-size=12288" -- craco start
 *
 * Multiple merge segments (all concatenated with spaces, then merged with existing):
 *   node ... "a b" "c" -- cmd   → merge "a b c"
 *
 * If there is no `--`, the entire argv after script name is treated as the command (no merge).
 */

const { spawn } = require('child_process')

const argv = process.argv.slice(2)
const sep = argv.indexOf('--')

function mergeNodeOptions(extra) {
  const existing = String(process.env.NODE_OPTIONS || '').trim()
  const add = String(extra || '').trim()
  if (!add) {
    return existing || undefined
  }
  if (!existing) {
    return add
  }
  return `${existing} ${add}`.trim()
}

if (sep === -1) {
  if (argv.length === 0) {
    process.stderr.write(
      'run-with-merged-node-options: missing command.\nUsage: node scripts/run-with-merged-node-options.cjs "<extra NODE_OPTIONS>" -- <command> [args...]\n',
    )
    process.exit(1)
  }
  const child = spawn(argv[0], argv.slice(1), { stdio: 'inherit', shell: true, env: process.env })
  child.on('exit', (code, signal) => {
    if (signal) {
      process.exit(1)
    }
    process.exit(code === null || code === undefined ? 0 : code)
  })
  child.on('error', (err) => {
    process.stderr.write(`${err.message}\n`)
    process.exit(1)
  })
} else {
  const mergeParts = argv.slice(0, sep)
  const cmd = argv.slice(sep + 1)
  if (cmd.length === 0) {
    process.stderr.write(
      'run-with-merged-node-options: nothing after `--`.\nUsage: node scripts/run-with-merged-node-options.cjs "<flags>" -- <command> [args...]\n',
    )
    process.exit(1)
  }
  const merged = mergeNodeOptions(mergeParts.join(' '))
  const env = { ...process.env }
  if (merged) {
    env.NODE_OPTIONS = merged
  } else {
    delete env.NODE_OPTIONS
  }
  const child = spawn(cmd[0], cmd.slice(1), { stdio: 'inherit', shell: true, env })
  child.on('exit', (code, signal) => {
    if (signal) {
      process.exit(1)
    }
    process.exit(code === null || code === undefined ? 0 : code)
  })
  child.on('error', (err) => {
    process.stderr.write(`${err.message}\n`)
    process.exit(1)
  })
}
