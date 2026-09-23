#!/usr/bin/env node
/**
 * Resolve monorepo package CLIs to `node <script>` (Windows-safe; avoids `.cmd` spawn EINVAL).
 * Used by run-with-merged-node-options.cjs and Playwright e2e wrappers.
 */
const fs = require('fs')
const path = require('path')

/** @type {Record<string, { packageName: string, scriptPath: string }>} */
const BARE_COMMAND_RESOLUTION = {
  craco: { packageName: '@craco/craco', scriptPath: 'dist/bin/craco.js' },
  jest: { packageName: 'jest', scriptPath: 'bin/jest.js' },
  'cross-env': { packageName: 'cross-env', scriptPath: 'src/bin/cross-env.js' },
  tsx: { packageName: 'tsx', scriptPath: 'dist/cli.mjs' },
}

/**
 * @param {string} cwd
 * @param {string} packageName
 * @param {string} scriptRelativePath
 * @returns {{ command: string, args: string[] } | null}
 */
function resolveNodePackageScriptFromRoots(cwd, packageName, scriptRelativePath) {
  const searchRoots = [cwd, path.join(cwd, '..'), path.join(cwd, '..', '..')]
  for (const root of searchRoots) {
    const scriptPath = path.join(root, 'node_modules', packageName, scriptRelativePath)
    if (fs.existsSync(scriptPath)) {
      return { command: process.execPath, args: [scriptPath] }
    }
  }
  return null
}

/**
 * @param {string} bareCommand e.g. `craco`, `jest`
 * @param {string} [cwd=process.cwd()]
 * @returns {{ command: string, args: string[], resolved: boolean }}
 */
function resolveBareNodeCommand(bareCommand, cwd = process.cwd()) {
  const cmd = String(bareCommand || '').trim()
  if (!cmd || cmd.includes('/') || cmd.includes('\\') || /\.(js|cjs|mjs)$/i.test(cmd)) {
    return { command: cmd, args: [], resolved: false }
  }

  const mapping = BARE_COMMAND_RESOLUTION[cmd]
  if (!mapping) {
    return { command: cmd, args: [], resolved: false }
  }

  const resolved = resolveNodePackageScriptFromRoots(cwd, mapping.packageName, mapping.scriptPath)
  if (!resolved) {
    return { command: cmd, args: [], resolved: false }
  }

  return { command: resolved.command, args: resolved.args, resolved: true }
}

module.exports = {
  BARE_COMMAND_RESOLUTION,
  resolveNodePackageScriptFromRoots,
  resolveBareNodeCommand,
}
