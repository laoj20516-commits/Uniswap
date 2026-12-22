/* eslint-env node */
'use strict'

const { spawn, spawnSync } = require('node:child_process')
const { closeSync, openSync, writeFileSync } = require('node:fs')
const path = require('node:path')
const net = require('node:net')

const DEV_SERVER_HOST = '127.0.0.1'
const DEV_SERVER_PORT = 3000
const START_TIMEOUT_MS = 600_000
const POLL_INTERVAL_MS = 1_000
const PID_FILE = path.join(__dirname, '.jest-cloud-dev-server.pid')
const LOG_FILE = path.join(__dirname, '.jest-cloud-dev-server.log')

function canConnect(host, port) {
  return new Promise((resolve) => {
    const socket = net.connect({ host, port })
    const done = (ok) => {
      try {
        socket.destroy()
      } catch {
        // ignore
      }
      resolve(ok)
    }
    socket.once('connect', () => done(true))
    socket.once('error', () => done(false))
    socket.setTimeout(1000, () => done(false))
  })
}

async function canRespondHttp(host, port) {
  if (typeof fetch !== 'function') {
    return canConnect(host, port)
  }
  try {
    const signal = AbortSignal.timeout(3000)
    const res = await fetch(`http://${host}:${port}/`, { signal })
    return typeof res.status === 'number'
  } catch {
    return false
  }
}

function getWindowsPidsListeningOnPort(port) {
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

function killWindowsPidTree(pid) {
  spawnSync('taskkill', ['/PID', String(pid), '/T', '/F'], { stdio: 'ignore' })
}

async function waitUntilReady(host, port, timeoutMs) {
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    // eslint-disable-next-line no-await-in-loop
    const ok = await canRespondHttp(host, port)
    if (ok) {
      return true
    }
    // eslint-disable-next-line no-await-in-loop
    await new Promise((resolve) => setTimeout(resolve, POLL_INTERVAL_MS))
  }
  return false
}

module.exports = async function globalSetup() {
  // Prefer an already-running real dev server if available.
  if (await canRespondHttp(DEV_SERVER_HOST, DEV_SERVER_PORT)) {
    process.env.CLOUD_TEST_DEV_SERVER_MANAGED_BY_JEST = '0'
    return
  }

  // Port is occupied but app is not responding; clean stale local server process tree.
  if (process.platform === 'win32' && (await canConnect(DEV_SERVER_HOST, DEV_SERVER_PORT))) {
    for (const pid of getWindowsPidsListeningOnPort(DEV_SERVER_PORT)) {
      killWindowsPidTree(pid)
    }
  }

  // Start the real web app server for integration-style functions tests.
  const outFd = openSync(LOG_FILE, 'a')
  const child = spawn('yarn', ['start'], {
    cwd: path.join(__dirname, '..'),
    detached: true,
    stdio: ['ignore', outFd, outFd],
    windowsHide: true,
    shell: true,
    env: {
      ...process.env,
      // Avoid opening browser in local envs.
      BROWSER: 'none',
    },
  })
  closeSync(outFd)
  child.unref()

  writeFileSync(PID_FILE, String(child.pid ?? ''))
  process.env.CLOUD_TEST_DEV_SERVER_MANAGED_BY_JEST = '1'

  const ready = await waitUntilReady(DEV_SERVER_HOST, DEV_SERVER_PORT, START_TIMEOUT_MS)
  if (!ready) {
    throw new Error(
      `Cloud functions tests could not reach http://${DEV_SERVER_HOST}:${DEV_SERVER_PORT} within ${START_TIMEOUT_MS}ms. Check ${LOG_FILE}`,
    )
  }
}
