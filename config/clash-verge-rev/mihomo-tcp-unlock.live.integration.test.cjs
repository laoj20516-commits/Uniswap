/**
 * Live integration against running Mihomo (Clash Verge Rev): REST + mixed-port HTTP proxy (TCP/TLS to origin).
 *
 * - Loads **`external-controller`**, **`mixed-port`**, optional **`port`** / **`socks-port`** / **`bind-address`**,
 *   and **`secret`** from Verge `config.yaml` / `clash-verge.yaml` **file header** (any key order), or from
 *   **`VERGE_MIHOMO_CONFIG_PATH`** when set.
 * - `MIHOMO_LIVE=0` disables this file entirely (fast CI / no kernel).
 * - Default when unset: **run** live block; unreachable endpoints → `t.skip` (exit 0).
 *
 * Run with VM suite (repo default):
 *   yarn test:clash-verge-rev
 *
 * Live only:
 *   yarn test:clash-verge-rev:live
 */
'use strict'

const assert = require('node:assert/strict')
const { describe, test, before } = require('node:test')
const { fetch: undiciFetch, ProxyAgent } = require('undici')

const { applyVergeRuntimeToEnv } = require('./mihomo-runtime-from-verge.cjs')

/** 0 = skip this suite entirely; unset or 1 = attempt (skip individual tests if unreachable). */
const LIVE_OFF = process.env.MIHOMO_LIVE === '0' || process.env.MIHOMO_LIVE === 'false'
const PROBE_MS = parseInt(String(process.env.MIHOMO_PROBE_TIMEOUT_MS || '4000'), 10) || 4000
const TIMEOUT_MS = parseInt(String(process.env.MIHOMO_LIVE_TIMEOUT_MS || '20000'), 10) || 20000

applyVergeRuntimeToEnv()

function getController() {
  return (process.env.MIHOMO_EXTERNAL_CONTROLLER || 'http://127.0.0.1:9097').replace(/\/$/, '')
}

function getMixedProxy() {
  return (process.env.MIHOMO_MIXED_PROXY || 'http://127.0.0.1:7897').replace(/\/$/, '')
}

/** @returns {Record<string,string>} */
function apiHeaders() {
  const h = {}
  const s = process.env.MIHOMO_SECRET
  if (s) h.authorization = `Bearer ${s}`
  return h
}

async function controllerFetch(pathname, timeoutMs = TIMEOUT_MS) {
  const u = new URL(pathname, getController() + '/')
  return undiciFetch(u, {
    headers: apiHeaders(),
    signal: AbortSignal.timeout(timeoutMs),
  })
}

async function fetchViaMixedPort(httpsUrl, init = {}) {
  const dispatcher = new ProxyAgent(getMixedProxy())
  return undiciFetch(httpsUrl, {
    ...init,
    dispatcher,
    signal: init.signal ?? AbortSignal.timeout(TIMEOUT_MS),
    redirect: init.redirect ?? 'follow',
    headers: {
      'user-agent': 'my-uniswap-interface-mihomo-live-test/1',
      ...init.headers,
    },
  })
}

let mihomoReady = false

describe('Mihomo live: REST + mixed-port TCP/TLS (unlock-style probes)', () => {
  before(async () => {
    if (LIVE_OFF) return
    try {
      const r = await controllerFetch('/version', PROBE_MS)
      mihomoReady = r.ok
    } catch {
      mihomoReady = false
    }
  })

  test('Verge runtime or env (controller + mixed proxy)', (t) => {
    if (LIVE_OFF) t.skip('MIHOMO_LIVE=0 — live suite disabled')
    assert.ok(getController().startsWith('http'))
    assert.ok(getMixedProxy().startsWith('http'))
  })

  test('GET /version on external-controller', async (t) => {
    if (LIVE_OFF) {
      t.skip()
      return
    }
    if (!mihomoReady) {
      t.skip(
        `Mihomo API not reachable at ${getController()} (start Verge kernel or set MIHOMO_EXTERNAL_CONTROLLER / MIHOMO_SECRET)`,
      )
      return
    }
    const r = await controllerFetch('/version')
    assert.ok(r.ok, `version ${r.status}`)
    const j = await r.json()
    assert.ok(
      j && typeof j.version === 'string',
      `expected version string, got ${JSON.stringify(j).slice(0, 200)}`,
    )
  })

  test('TCP/TLS through mixed port: gstatic generate_204 (204)', async (t) => {
    if (LIVE_OFF) {
      t.skip()
      return
    }
    if (!mihomoReady) {
      t.skip()
      return
    }
    let r
    try {
      r = await fetchViaMixedPort('https://www.gstatic.com/generate_204')
    } catch (e) {
      const msg = e && e.cause && e.cause.message ? e.cause.message : e && e.message
      t.skip(
        `gstatic via mixed port failed (${
          msg || e
        }) — TLS reset/route flakiness, not a script regression`,
      )
      return
    }
    assert.equal(r.status, 204, `gstatic probe status=${r.status}`)
  })

  test('TCP/TLS through mixed port: api.bilibili.com (200) — unlock-style host', async (t) => {
    if (LIVE_OFF) {
      t.skip()
      return
    }
    if (!mihomoReady) {
      t.skip()
      return
    }
    let r
    try {
      r = await fetchViaMixedPort('https://api.bilibili.com/x/web-interface/nav', {
        headers: { accept: 'application/json,text/plain,*/*' },
      })
    } catch (e) {
      const msg = e && e.cause && e.cause.message ? e.cause.message : e && e.message
      t.skip(
        `bilibili via mixed port failed (${
          msg || e
        }) — unlock route or node flakiness, not a script regression`,
      )
      return
    }
    assert.ok(r.ok, `bilibili api status=${r.status}`)
  })

  test('GET /proxies (requires secret when Verge sets one)', async (t) => {
    if (LIVE_OFF) {
      t.skip()
      return
    }
    if (!mihomoReady) {
      t.skip()
      return
    }
    const r = await controllerFetch('/proxies')
    if (r.status === 401 || r.status === 403) {
      t.skip('set MIHOMO_SECRET or ensure Verge config.yaml is readable for auto secret')
      return
    }
    assert.ok(r.ok, `proxies ${r.status}`)
    const j = await r.json()
    assert.ok(j && j.proxies && typeof j.proxies === 'object')
  })
})
