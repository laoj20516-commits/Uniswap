/* eslint-env node */
'use strict'

const { existsSync, readFileSync, unlinkSync } = require('node:fs')
const { spawnSync } = require('node:child_process')
const path = require('node:path')

const PID_FILE = path.join(__dirname, '.jest-cloud-dev-server.pid')

function safeUnlink(filePath) {
  try {
    unlinkSync(filePath)
  } catch {
    // ignore
  }
}

module.exports = async function globalTeardown() {
  if (!existsSync(PID_FILE)) {
    return
  }

  const raw = readFileSync(PID_FILE, 'utf8').trim()
  safeUnlink(PID_FILE)
  const pid = Number(raw)
  if (!Number.isFinite(pid) || pid <= 0) {
    return
  }

  // Kill the process tree spawned by globalSetup when running on Windows.
  if (process.platform === 'win32') {
    spawnSync('taskkill', ['/PID', String(pid), '/T', '/F'], { stdio: 'ignore' })
    return
  }

  try {
    process.kill(pid, 'SIGTERM')
  } catch {
    // ignore
  }
}
