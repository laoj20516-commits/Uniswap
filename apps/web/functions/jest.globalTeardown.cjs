/* eslint-env node */
'use strict'

const { existsSync, readFileSync, unlinkSync } = require('node:fs')
const { spawnSync } = require('node:child_process')
const path = require('node:path')
const net = require('node:net')

const DEV_SERVER_PORT = 3000
const BACKEND_PORT = Number.parseInt(process.env.BACKEND_PORT || '4000', 10) || 4000

const PID_FILE = path.join(__dirname, '.jest-cloud-dev-server.pid')
const MANAGED_FLAG_FILE = path.join(__dirname, '.jest-cloud-dev-server.managed')
const BACKEND_PID_FILE = path.join(__dirname, '.jest-cloud-backend.pid')
const BACKEND_MANAGED_FLAG_FILE = path.join(__dirname, '.jest-cloud-backend.managed')
const ENV_MARKER_FILE = path.join(__dirname, '.jest-cloud-env.json')

function safeUnlink(filePath) {
  try {
    unlinkSync(filePath)
  } catch {
    // ignore
  }
}

function getPidsListeningOnPort(port) {
  if (process.platform === 'win32') {
    const result = spawnSync('netstat', ['-ano'], { encoding: 'utf8' })
    if (result.status !== 0 || !result.stdout) {
      return []
    }
    const pids = new Set()
    for (const line of result.stdout.split(/\r?\n/)) {
      if (!line.includes(`:${port}`) || !line.includes('LISTENING')) {
        continue
      }
      const m = line.trim().match(/\s+(\d+)\s*$/)
      if (m?.[1]) {
        pids.add(Number(m[1]))
      }
    }
    return [...pids].filter((pid) => Number.isFinite(pid) && pid > 0)
  }

  const result = spawnSync('lsof', ['-ti', `TCP:${port}`, `-sTCP:LISTEN`], { encoding: 'utf8' })
  if (result.status !== 0 || !result.stdout) {
    return []
  }
  return result.stdout
    .split(/\r?\n/)
    .map((line) => Number(line.trim()))
    .filter((pid) => Number.isFinite(pid) && pid > 0)
}

function killPidTree(pid) {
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

function killListenersOnPort(port) {
  for (const pid of getPidsListeningOnPort(port)) {
    killPidTree(pid)
  }
}

function isPortFree(port) {
  return new Promise((resolve) => {
    const socket = net.connect({ host: '127.0.0.1', port })
    const done = (free) => {
      try {
        socket.destroy()
      } catch {
        // ignore
      }
      resolve(free)
    }
    socket.once('connect', () => done(false))
    socket.once('error', () => done(true))
    socket.setTimeout(500, () => done(true))
  })
}

async function waitPortFree(port, timeoutMs = 5_000) {
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    // eslint-disable-next-line no-await-in-loop
    if (await isPortFree(port)) {
      return
    }
    // eslint-disable-next-line no-await-in-loop
    await new Promise((resolve) => setTimeout(resolve, 250))
    killListenersOnPort(port)
  }
}

async function teardownManagedProcess({ managedEnvKey, managedFlagFile, pidFile, port }) {
  const managed = existsSync(managedFlagFile) || process.env[managedEnvKey] === '1'
  const pidRaw = existsSync(pidFile) ? readFileSync(pidFile, 'utf8').trim() : ''
  safeUnlink(pidFile)
  safeUnlink(managedFlagFile)

  if (!managed) {
    return
  }

  const pid = Number(pidRaw)
  if (Number.isFinite(pid) && pid > 0) {
    killPidTree(pid)
  }
  killListenersOnPort(port)
  await waitPortFree(port)
}

module.exports = async function globalTeardown() {
  // Tear down Wrangler first (depends on backend for live requests during shutdown races).
  await teardownManagedProcess({
    managedEnvKey: 'CLOUD_TEST_DEV_SERVER_MANAGED_BY_JEST',
    managedFlagFile: MANAGED_FLAG_FILE,
    pidFile: PID_FILE,
    port: DEV_SERVER_PORT,
  })
  await teardownManagedProcess({
    managedEnvKey: 'CLOUD_TEST_BACKEND_MANAGED_BY_JEST',
    managedFlagFile: BACKEND_MANAGED_FLAG_FILE,
    pidFile: BACKEND_PID_FILE,
    port: BACKEND_PORT,
  })
  safeUnlink(ENV_MARKER_FILE)
}
