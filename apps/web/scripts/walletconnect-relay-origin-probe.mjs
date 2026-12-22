#!/usr/bin/env node
/**
 * Probe whether WalletConnect relay accepts a page Origin for REACT_APP_WALLET_CONNECT_PROJECT_ID.
 *
 * Reown enforces the project's Domain allowlist on the relay WebSocket: a non-allowlisted Origin is
 * closed with `3000 Unauthorized: origin not allowed`, which the browser SDK surfaces as repeated
 * "Connection interrupted while trying to subscribe". Fix in https://cloud.reown.com → project → Domain.
 *
 * Usage:
 *   node apps/web/scripts/walletconnect-relay-origin-probe.mjs https://syncnode.tail99c1b6.ts.net:10000 [more origins…]
 *
 * Env: REACT_APP_WALLET_CONNECT_PROJECT_ID, HTTPS_PROXY / HTTP_PROXY (falls back to repo-root .env.local / .env.defaults).
 */

import { randomBytes } from 'node:crypto'
import { existsSync, readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import path from 'node:path'
import process from 'node:process'
import { fileURLToPath, pathToFileURL } from 'node:url'

const RELAY_URL = 'wss://relay.walletconnect.org'
const STABLE_MS = 4000
const TIMEOUT_MS = 15000

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..')
const require = createRequire(path.join(repoRoot, 'package.json'))

/** @param {string} key */
function readEnv(key) {
  const fromProcess = process.env[key]?.trim()
  if (fromProcess) {
    return fromProcess
  }
  for (const file of ['.env.local', '.env.defaults']) {
    const full = path.join(repoRoot, file)
    if (!existsSync(full)) {
      continue
    }
    const prefix = `${key}=`
    const line = readFileSync(full, 'utf8')
      .split(/\r?\n/)
      .find((entry) => entry.startsWith(prefix))
    const value = line?.slice(prefix.length).trim()
    if (value) {
      return value
    }
  }
  return undefined
}

/**
 * @param {string} origin
 * @returns {Promise<{ origin: string, allowed: boolean | null, detail: string }>}
 */
export async function probeWalletConnectRelayOrigin(origin) {
  const projectId = readEnv('REACT_APP_WALLET_CONNECT_PROJECT_ID')
  if (!projectId) {
    return { origin, allowed: null, detail: 'REACT_APP_WALLET_CONNECT_PROJECT_ID not set' }
  }
  const { generateKeyPair, signJWT } = require('@walletconnect/relay-auth')
  const WebSocket = require('ws')
  const proxy = readEnv('HTTPS_PROXY') || readEnv('HTTP_PROXY')
  const agent = proxy ? new (require('https-proxy-agent').HttpsProxyAgent)(proxy) : undefined

  const auth = await signJWT(randomBytes(32).toString('hex'), RELAY_URL, 300, generateKeyPair())
  const url = `${RELAY_URL}/?auth=${auth}&projectId=${projectId}&ua=wc-2/js/origin-probe&useOnCloseEvent=true`

  return new Promise((resolve) => {
    let settled = false
    /** @type {ReturnType<typeof setTimeout> | undefined} */
    let stableTimer
    /** @param {boolean | null} allowed @param {string} detail */
    const done = (allowed, detail) => {
      if (settled) {
        return
      }
      settled = true
      clearTimeout(stableTimer)
      clearTimeout(timeoutTimer)
      ws.terminate()
      resolve({ origin, allowed, detail })
    }
    const ws = new WebSocket(url, { agent, headers: { Origin: origin } })
    const timeoutTimer = setTimeout(() => done(null, `no response within ${TIMEOUT_MS}ms`), TIMEOUT_MS)
    ws.on('open', () => {
      stableTimer = setTimeout(() => done(true, 'relay accepted origin'), STABLE_MS)
    })
    ws.on('message', (data) => {
      const text = String(data)
      if (/origin not allowed/i.test(text)) {
        done(false, text.slice(0, 200))
      }
    })
    ws.on('close', (code, reason) => {
      const why = `closed ${code} ${String(reason)}`.trim()
      done(/origin not allowed/i.test(why) ? false : null, why)
    })
    ws.on('unexpected-response', (_req, res) => done(null, `HTTP ${res.statusCode}`))
    ws.on('error', (e) => done(null, e.message))
  })
}

/** @param {{ origin: string, allowed: boolean | null, detail: string }} result */
export function formatProbeResult(result) {
  if (result.allowed === true) {
    return `[wc-relay-origin] OK ${result.origin}`
  }
  if (result.allowed === false) {
    const host = new URL(result.origin).hostname
    return [
      `[wc-relay-origin] BLOCKED ${result.origin}: ${result.detail}`,
      `[wc-relay-origin] Add "${host}" to the Domain allowlist of this projectId at https://cloud.reown.com (project → Domain), then reload the phone page.`,
    ].join('\n')
  }
  return `[wc-relay-origin] UNKNOWN ${result.origin}: ${result.detail}`
}

const isMain = process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href
if (isMain) {
  const origins = process.argv.slice(2)
  if (origins.length === 0) {
    console.error('Usage: node apps/web/scripts/walletconnect-relay-origin-probe.mjs <origin> [origin…]')
    process.exit(1)
  }
  let blocked = false
  for (const origin of origins) {
    const result = await probeWalletConnectRelayOrigin(origin)
    console.log(formatProbeResult(result))
    blocked ||= result.allowed === false
  }
  process.exit(blocked ? 2 : 0)
}
