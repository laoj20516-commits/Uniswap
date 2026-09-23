/**
 * Resolve the `forge` executable (Windows: often installed but not on PATH).
 */
const fs = require('fs')
const os = require('os')
const path = require('path')
const { spawnSync } = require('child_process')

function fileExists(filePath) {
  try {
    return fs.existsSync(filePath)
  } catch {
    return false
  }
}

function windowsForgeCandidates() {
  const home = process.env.USERPROFILE || process.env.HOME || os.homedir()
  if (!home) {
    return []
  }
  return [
    path.join(home, '.foundry', 'bin', 'forge.exe'),
    path.join(home, '.cargo', 'bin', 'forge.exe'),
  ]
}

function resolveForgeExecutable() {
  if (process.env.FOUNDRY_BIN) {
    return process.env.FOUNDRY_BIN
  }

  if (process.platform === 'win32') {
    for (const candidate of windowsForgeCandidates()) {
      if (fileExists(candidate)) {
        return candidate
      }
    }
  }

  const onPath = spawnSync('forge', ['--version'], {
    encoding: 'utf8',
    shell: process.platform === 'win32',
  })
  if (onPath.status === 0) {
    return 'forge'
  }

  return 'forge'
}

/** True when `forge --version` succeeds or a known Windows path exists. */
function isForgeAvailable() {
  const exe = resolveForgeExecutable()
  if (exe !== 'forge' && fileExists(exe)) {
    return true
  }
  const probe = spawnSync(exe, ['--version'], {
    encoding: 'utf8',
    shell: process.platform === 'win32' && exe === 'forge',
  })
  return probe.status === 0
}

module.exports = { resolveForgeExecutable, isForgeAvailable }
