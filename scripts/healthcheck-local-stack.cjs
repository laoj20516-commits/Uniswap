#!/usr/bin/env node
/* eslint-disable no-console */
const http = require('http')
const https = require('https')
const { URL } = require('url')
const loadMonorepoEnvDefaults = require('./load-env-defaults.cjs')

loadMonorepoEnvDefaults()

const WEB_ORIGIN = process.env.PUBLIC_ORIGIN || 'http://127.0.0.1:3000'
const BACKEND_BASE = process.env.BACKEND_BASE_URL || process.env.REACT_APP_BACKEND_BASE_URL || 'http://127.0.0.1:4000'
const RPC_LOCAL = process.env.REACT_APP_LOCAL_ANVIL_RPC_1 || 'http://127.0.0.1:8545'
const RPC_STUB_BASE = process.env.REACT_APP_DEV_RPC_STUB_URL || 'http://127.0.0.1:4001'

function request({ method = 'GET', url, headers = {}, body, timeoutMs = 2500 }) {
  return new Promise((resolve) => {
    const u = new URL(url)
    const lib = u.protocol === 'https:' ? https : http
    const req = lib.request(
      {
        method,
        hostname: u.hostname,
        port: u.port || (u.protocol === 'https:' ? 443 : 80),
        path: `${u.pathname}${u.search}`,
        headers,
      },
      (res) => {
        let data = ''
        res.on('data', (chunk) => {
          data += chunk.toString()
        })
        res.on('end', () => {
          resolve({
            ok: res.statusCode >= 200 && res.statusCode < 300,
            status: res.statusCode,
            body: data,
          })
        })
      },
    )
    req.setTimeout(timeoutMs, () => {
      req.destroy(new Error('timeout'))
    })
    req.on('error', (err) => {
      resolve({
        ok: false,
        status: 0,
        error: err.message,
      })
    })
    if (body) {
      req.write(body)
    }
    req.end()
  })
}

async function check(name, fn) {
  try {
    const result = await fn()
    const mark = result.ok ? 'OK' : 'FAIL'
    const detail = result.detail || (result.status ? `status=${result.status}` : result.error || 'unknown')
    console.log(`[${mark}] ${name} -> ${detail}`)
    return result.ok
  } catch (err) {
    console.log(`[FAIL] ${name} -> ${err instanceof Error ? err.message : String(err)}`)
    return false
  }
}

async function main() {
  console.log('Local stack healthcheck')
  console.log(`- web: ${WEB_ORIGIN}`)
  console.log(`- backend: ${BACKEND_BASE}`)
  console.log(`- anvil: ${RPC_LOCAL}`)
  console.log(`- rpc-stub: ${RPC_STUB_BASE}`)
  console.log('')

  const checks = []

  checks.push(
    check('web /', async () => {
      const r = await request({ url: WEB_ORIGIN })
      return { ok: r.ok, status: r.status, error: r.error, detail: r.status ? `status=${r.status}` : r.error }
    }),
  )

  checks.push(
    check('backend /health', async () => {
      const r = await request({ url: `${BACKEND_BASE}/health` })
      return { ok: r.ok, status: r.status, error: r.error, detail: r.status ? `status=${r.status}` : r.error }
    }),
  )

  checks.push(
    check('backend /api/for/Quote', async () => {
      const payload = JSON.stringify({
        countryCode: 'US',
        destinationCurrencyCode: 'ETH',
        sourceAmount: 100,
        sourceCurrencyCode: 'USD',
      })
      const r = await request({
        method: 'POST',
        url: `${BACKEND_BASE}/api/for/Quote`,
        body: payload,
        headers: { 'content-type': 'application/json', 'content-length': Buffer.byteLength(payload) },
      })
      return { ok: r.ok, status: r.status, error: r.error, detail: r.status ? `status=${r.status}` : r.error }
    }),
  )

  checks.push(
    check('backend /api/for/WidgetUrl', async () => {
      const payload = JSON.stringify({
        sourceAmount: 100,
        sourceCurrencyCode: 'USD',
        destinationCurrencyCode: 'ETH',
        countryCode: 'US',
        serviceProvider: 'meld',
        walletAddress: '0x0000000000000000000000000000000000000001',
        externalSessionId: 'local-healthcheck',
      })
      const r = await request({
        method: 'POST',
        url: `${BACKEND_BASE}/api/for/WidgetUrl`,
        body: payload,
        headers: { 'content-type': 'application/json', 'content-length': Buffer.byteLength(payload) },
      })
      return { ok: r.ok, status: r.status, error: r.error, detail: r.status ? `status=${r.status}` : r.error }
    }),
  )

  checks.push(
    check('rpc-stub /api/rpc?chainId=1', async () => {
      const payload = JSON.stringify({
        jsonrpc: '2.0',
        id: 1,
        method: 'eth_chainId',
        params: [],
      })
      const r = await request({
        method: 'POST',
        url: `${RPC_STUB_BASE}/api/rpc?chainId=1`,
        body: payload,
        headers: { 'content-type': 'application/json', 'content-length': Buffer.byteLength(payload) },
      })
      return { ok: r.ok, status: r.status, error: r.error, detail: r.status ? `status=${r.status}` : r.error }
    }),
  )

  checks.push(
    check('anvil eth_chainId', async () => {
      const payload = JSON.stringify({
        jsonrpc: '2.0',
        id: 1,
        method: 'eth_chainId',
        params: [],
      })
      const r = await request({
        method: 'POST',
        url: RPC_LOCAL,
        body: payload,
        headers: { 'content-type': 'application/json', 'content-length': Buffer.byteLength(payload) },
      })
      return { ok: r.ok, status: r.status, error: r.error, detail: r.status ? `status=${r.status}` : r.error }
    }),
  )

  const results = await Promise.all(checks)
  const failed = results.filter((x) => !x).length
  console.log('')
  if (failed === 0) {
    console.log('All checks passed.')
    process.exit(0)
  }
  console.log(`${failed} check(s) failed.`)
  process.exit(1)
}

main()
