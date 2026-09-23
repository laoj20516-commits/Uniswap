'use strict'

const { test, afterEach } = require('node:test')
const assert = require('node:assert/strict')
const http = require('node:http')

const KEYS = ['ANVIL_E2E_READY_PORT', 'ANVIL_BASE_READY_PORT']

/** @type {NodeJS.ProcessEnv} */
const saved = {}

afterEach(() => {
  for (const key of KEYS) {
    if (saved[key] === undefined) {
      delete process.env[key]
    } else {
      process.env[key] = saved[key]
    }
  }
  delete require.cache[require.resolve('./anvil-e2e-ready-server.mjs')]
})

/** @param {Record<string, string | undefined>} patch */
async function loadModule(patch) {
  for (const key of KEYS) {
    saved[key] = process.env[key]
  }
  for (const key of KEYS) {
    delete process.env[key]
  }
  Object.assign(process.env, patch)
  delete require.cache[require.resolve('./anvil-e2e-ready-server.mjs')]
  return import('./anvil-e2e-ready-server.mjs')
}

test('resolveAnvilE2eReadyUrl defaults to /ready on 127.0.0.1:18545', async () => {
  const mod = await loadModule({})
  assert.equal(mod.resolveAnvilE2eReadyPort(), 18_545)
  assert.equal(mod.resolveAnvilE2eReadyUrl(), 'http://127.0.0.1:18545/ready')
  assert.equal(mod.resolveAnvilReadyUrl('mainnet'), 'http://127.0.0.1:18545/ready')
})

test('resolveAnvilReadyUrl base defaults to 18546', async () => {
  const mod = await loadModule({})
  assert.equal(mod.resolveAnvilReadyPort('base'), 18_546)
  assert.equal(mod.resolveAnvilReadyUrl('base'), 'http://127.0.0.1:18546/ready')
})

test('resolveAnvilE2eReadyUrl honors ANVIL_E2E_READY_PORT', async () => {
  const mod = await loadModule({ ANVIL_E2E_READY_PORT: '19999' })
  assert.equal(mod.resolveAnvilE2eReadyUrl(), 'http://127.0.0.1:19999/ready')
})

test('startAnvilReadyServer without checkForkState serves plaintext ok (prewarm/skipPrepare only)', async () => {
  const mod = await loadModule({ ANVIL_BASE_READY_PORT: '45679' })
  const { close, port } = await mod.startAnvilReadyServer('base')
  assert.equal(port, 45_679)
  try {
    const url = `http://127.0.0.1:${port}/ready`
    const body = await new Promise((resolve, reject) => {
      http
        .get(url, (res) => {
          let data = ''
          res.on('data', (chunk) => {
            data += chunk
          })
          res.on('end', () => resolve({ status: res.statusCode, data }))
        })
        .on('error', reject)
    })
    assert.equal(body.status, 200)
    assert.equal(body.data, 'ok')
  } finally {
    close()
  }
})

test('startAnvilE2eReadyServer serves GET /ready', async () => {
  const mod = await loadModule({ ANVIL_E2E_READY_PORT: '45678' })
  const { close, port } = await mod.startAnvilE2eReadyServer()
  assert.equal(port, 45_678)
  try {
    const url = `http://127.0.0.1:${port}/ready`
    const body = await new Promise((resolve, reject) => {
      http
        .get(url, (res) => {
          let data = ''
          res.on('data', (chunk) => {
            data += chunk
          })
          res.on('end', () => resolve({ status: res.statusCode, data }))
        })
        .on('error', reject)
    })
    assert.equal(body.status, 200)
    assert.equal(body.data, 'ok')
  } finally {
    close()
  }
})

test('startAnvilReadyServer with checkForkState returns JSON and 503 on failure', async () => {
  const mod = await loadModule({ ANVIL_E2E_READY_PORT: '45681' })
  const { close, port } = await mod.startAnvilReadyServer('mainnet', {
    anvilRpcUrl: 'http://127.0.0.1:8545',
    checkForkState: true,
    probeForkState: async () => ({ ok: false, reason: 'historical_state_unavailable_getCode' }),
  })
  assert.equal(port, 45_681)
  try {
    const url = `http://127.0.0.1:${port}/ready`
    const body = await new Promise((resolve, reject) => {
      http
        .get(url, (res) => {
          let data = ''
          res.on('data', (chunk) => {
            data += chunk
          })
          res.on('end', () => resolve({ status: res.statusCode, data }))
        })
        .on('error', reject)
    })
    assert.equal(body.status, 503)
    const json = JSON.parse(body.data)
    assert.equal(json.ok, false)
    assert.equal(json.forkStateConformance.reason, 'historical_state_unavailable_getCode')
  } finally {
    close()
  }
})

test('startAnvilReadyServer with checkForkState returns JSON ok when probe passes', async () => {
  const mod = await loadModule({ ANVIL_E2E_READY_PORT: '45682' })
  const { close, port } = await mod.startAnvilReadyServer('mainnet', {
    checkForkState: true,
    probeForkState: async () => ({ ok: true, details: { codeBytes: 4 } }),
  })
  try {
    const url = `http://127.0.0.1:${port}/ready`
    const body = await new Promise((resolve, reject) => {
      http
        .get(url, (res) => {
          let data = ''
          res.on('data', (chunk) => {
            data += chunk
          })
          res.on('end', () => resolve({ status: res.statusCode, data }))
        })
        .on('error', reject)
    })
    assert.equal(body.status, 200)
    const json = JSON.parse(body.data)
    assert.equal(json.ok, true)
    assert.equal(json.forkStateConformance.ok, true)
  } finally {
    close()
  }
})

test('startAnvilReadyServer base with checkForkState returns JSON ok (parity with mainnet)', async () => {
  const mod = await loadModule({ ANVIL_BASE_READY_PORT: '45683' })
  const { close, port } = await mod.startAnvilReadyServer('base', {
    checkForkState: true,
    probeForkState: async () => ({ ok: true, details: { mode: 'base', codeBytes: 4 } }),
  })
  try {
    const url = `http://127.0.0.1:${port}/ready`
    const body = await new Promise((resolve, reject) => {
      http
        .get(url, (res) => {
          let data = ''
          res.on('data', (chunk) => {
            data += chunk
          })
          res.on('end', () => resolve({ status: res.statusCode, data }))
        })
        .on('error', reject)
    })
    assert.equal(body.status, 200)
    const json = JSON.parse(body.data)
    assert.equal(json.ok, true)
    assert.equal(json.forkStateConformance.ok, true)
    assert.equal(json.forkStateConformance.details.mode, 'base')
  } finally {
    close()
  }
})

test('startAnvilReadyServer reclaims port held by another Node process', async () => {
  const { spawn } = require('node:child_process')
  const mod = await loadModule({ ANVIL_BASE_READY_PORT: '45680' })
  const holder = spawn(
    process.execPath,
    [
      '-e',
      "require('http').createServer((_q,r)=>r.end('stale')).listen(45680,'127.0.0.1',()=>console.log('listening'))",
    ],
    { stdio: ['ignore', 'pipe', 'pipe'] },
  )
  try {
    await new Promise((resolve, reject) => {
      const t = setTimeout(() => reject(new Error('holder did not listen')), 5000)
      holder.stdout.on('data', (buf) => {
        if (String(buf).includes('listening')) {
          clearTimeout(t)
          resolve()
        }
      })
      holder.on('error', reject)
      holder.on('exit', (code) => {
        clearTimeout(t)
        reject(new Error(`holder exited early code=${code}`))
      })
    })
    // Must free the other Node listener instead of unhandled EADDRINUSE.
    const ready = await mod.startAnvilReadyServer('base')
    assert.equal(ready.port, 45_680)
    try {
      const res = await fetch(`http://127.0.0.1:${ready.port}/ready`)
      assert.equal(res.status, 200)
      assert.equal(await res.text(), 'ok')
    } finally {
      ready.close()
    }
  } finally {
    try {
      holder.kill('SIGKILL')
    } catch {
      /* already gone */
    }
  }
})
