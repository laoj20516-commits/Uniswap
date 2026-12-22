#!/usr/bin/env node
/**
 * Expose apps/web CRA on the public internet via Tailscale Funnel.
 * Phones do not need the Tailscale app — they open the printed HTTPS MagicDNS URL.
 *
 * Local CRA stays HTTP on 127.0.0.1:<PORT>. Public TLS is terminated by Tailscale.
 * Public Funnel HTTPS uses FUNNEL_HTTPS_PORT (default 10000). Tailscale Funnel is
 * reliable on 443 / 8443 / 10000; :3000 often fails on cellular even when PC curl works.
 * Do NOT attach packages/syncnode-v2.4/certs (localhost SAN only) to the Funnel hostname.
 * SyncNode Funnel on :8443 / :443 path-routing is left untouched (never `funnel reset`).
 *
 * Usage:
 *   node apps/web/scripts/tailscale-funnel-web.mjs on
 *   node apps/web/scripts/tailscale-funnel-web.mjs off
 *   node apps/web/scripts/tailscale-funnel-web.mjs status
 *
 * Env:
 *   PORT — local CRA listen port (default 3000)
 *   FUNNEL_HTTPS_PORT — public Funnel HTTPS port (default 10000; prefer 443|8443|10000)
 *   REACT_APP_TAILSCALE_FUNNEL_HOST — override MagicDNS host (no scheme/port)
 */

import { execFileSync, spawnSync } from 'node:child_process'
import process from 'node:process'
import { formatProbeResult, probeWalletConnectRelayOrigin } from './walletconnect-relay-origin-probe.mjs'

const DEFAULT_HOST = 'syncnode.tail99c1b6.ts.net'
const DEFAULT_LOCAL_PORT = 3000
/** Tailscale Funnel public HTTPS ports that work for phones without the Tailscale app. */
const DEFAULT_FUNNEL_HTTPS_PORT = 10000
const LEGACY_FUNNEL_HTTPS_PORT = 3000

function usageAndExit(code = 1) {
  console.error(`Usage: node apps/web/scripts/tailscale-funnel-web.mjs <on|off|status>

  on     — funnel --bg --https=<FUNNEL_HTTPS_PORT> http://127.0.0.1:<PORT>
  off    — funnel --https=<FUNNEL_HTTPS_PORT> off  (does not reset SyncNode :8443)
  status — print funnel status + phone origin

Env:
  PORT (default ${DEFAULT_LOCAL_PORT})
  FUNNEL_HTTPS_PORT (default ${DEFAULT_FUNNEL_HTTPS_PORT}; use 443, 8443, or 10000)
  REACT_APP_TAILSCALE_FUNNEL_HOST (default ${DEFAULT_HOST})`)
  process.exit(code)
}

function parsePort(raw, label, fallback) {
  if (!raw) {
    return fallback
  }
  const n = Number(raw)
  if (!Number.isInteger(n) || n < 1 || n > 65535) {
    throw new Error(`Invalid ${label}=${JSON.stringify(raw)}; expected 1–65535`)
  }
  return n
}

function resolveFunnelHost() {
  const fromEnv = process.env.REACT_APP_TAILSCALE_FUNNEL_HOST?.trim()
  if (fromEnv) {
    return fromEnv.replace(/^https?:\/\//i, '').replace(/\/$/, '').split(':')[0]
  }
  try {
    const out = execFileSync('tailscale', ['status', '--json'], {
      encoding: 'utf8',
      windowsHide: true,
      maxBuffer: 4 * 1024 * 1024,
    })
    const dns = JSON.parse(out)?.Self?.DNSName
    if (typeof dns === 'string' && dns.length > 0) {
      return dns.replace(/\.$/, '')
    }
  } catch {
    // fall through to default
  }
  return DEFAULT_HOST
}

function phoneOrigin(host, httpsPort) {
  if (httpsPort === 443) {
    return `https://${host}`
  }
  return `https://${host}:${httpsPort}`
}

/**
 * @param {string[]} args
 * @param {{ allowNonZero?: boolean }} [opts]
 */
function runTailscale(args, opts = {}) {
  const result = spawnSync('tailscale', args, {
    encoding: 'utf8',
    windowsHide: true,
    shell: false,
  })
  const stdout = (result.stdout || '').trim()
  const stderr = (result.stderr || '').trim()
  if (stdout) {
    console.log(stdout)
  }
  if (stderr) {
    console.error(stderr)
  }
  if (result.error) {
    throw result.error
  }
  if (result.status !== 0 && !opts.allowNonZero) {
    const err = new Error(`tailscale ${args.join(' ')} exited ${result.status}`)
    err.status = result.status
    err.stderr = stderr
    throw err
  }
  return { status: result.status ?? 1, stdout, stderr }
}

function disableFunnelHttpsPort(httpsPort) {
  const { status, stderr } = runTailscale(['funnel', `--https=${httpsPort}`, 'off'], { allowNonZero: true })
  if (status === 0 || /handler does not exist/i.test(stderr)) {
    return
  }
  throw new Error(`tailscale funnel --https=${httpsPort} off failed (exit ${status})`)
}

function cmdOn(localPort, httpsPort, host) {
  const target = `http://127.0.0.1:${localPort}`
  // Drop legacy :3000 Funnel so phones are not pointed at a carrier-blocked port.
  if (httpsPort !== LEGACY_FUNNEL_HTTPS_PORT) {
    console.log(`[funnel:web] clearing legacy Funnel HTTPS :${LEGACY_FUNNEL_HTTPS_PORT} (if any)`)
    disableFunnelHttpsPort(LEGACY_FUNNEL_HTTPS_PORT)
  }
  console.log(`[funnel:web] enabling Funnel HTTPS :${httpsPort} → ${target} (bg)`)
  runTailscale(['funnel', '--bg', `--https=${httpsPort}`, target])
  const origin = phoneOrigin(host, httpsPort)
  console.log(`[funnel:web] phone origin (no Tailscale app): ${origin}`)
  console.log(`[funnel:web] keep SyncNode Funnel :8443 unchanged; local CRA stays http://localhost:${localPort}`)
  console.log('[funnel:web] Passkey local stub remains localhost-only')
  if (![443, 8443, 10000].includes(httpsPort)) {
    console.warn(
      `[funnel:web] warning: FUNNEL_HTTPS_PORT=${httpsPort} may be blocked on cellular; prefer 443, 8443, or 10000`,
    )
  }
}

function cmdOff(httpsPort) {
  console.log(`[funnel:web] disabling Funnel HTTPS :${httpsPort} only (not funnel reset)`)
  disableFunnelHttpsPort(httpsPort)
  console.log(`[funnel:web] Funnel :${httpsPort} off`)
  if (httpsPort !== LEGACY_FUNNEL_HTTPS_PORT) {
    disableFunnelHttpsPort(LEGACY_FUNNEL_HTTPS_PORT)
  }
}

function cmdStatus(localPort, httpsPort, host) {
  console.log(`[funnel:web] expected phone origin: ${phoneOrigin(host, httpsPort)}`)
  console.log(
    `[funnel:web] local CRA: http://127.0.0.1:${localPort} (open http://localhost:${localPort} on this machine)`,
  )
  console.log('[funnel:web] --- tailscale funnel status ---')
  runTailscale(['funnel', 'status'], { allowNonZero: true })
}

/** WalletConnect relay rejects origins missing from the Reown project Domain allowlist (close 3000). */
async function reportWalletConnectRelayOrigin(host, httpsPort) {
  try {
    console.log(formatProbeResult(await probeWalletConnectRelayOrigin(phoneOrigin(host, httpsPort))))
  } catch (e) {
    console.warn(`[funnel:web] WalletConnect relay origin probe failed: ${e instanceof Error ? e.message : String(e)}`)
  }
}

async function main() {
  const action = (process.argv[2] || '').trim().toLowerCase()
  if (!action || action === '-h' || action === '--help' || action === 'help') {
    usageAndExit(action ? 0 : 1)
  }
  if (!['on', 'off', 'status'].includes(action)) {
    usageAndExit(1)
  }

  const localPort = parsePort(process.env.PORT?.trim(), 'PORT', DEFAULT_LOCAL_PORT)
  const httpsPort = parsePort(
    process.env.FUNNEL_HTTPS_PORT?.trim(),
    'FUNNEL_HTTPS_PORT',
    DEFAULT_FUNNEL_HTTPS_PORT,
  )
  const host = resolveFunnelHost()

  if (action === 'on') {
    cmdOn(localPort, httpsPort, host)
    await reportWalletConnectRelayOrigin(host, httpsPort)
    return
  }
  if (action === 'off') {
    cmdOff(httpsPort)
    return
  }
  cmdStatus(localPort, httpsPort, host)
  await reportWalletConnectRelayOrigin(host, httpsPort)
}

try {
  await main()
} catch (e) {
  const msg = e instanceof Error ? e.message : String(e)
  console.error(`[funnel:web] ${msg}`)
  if (/ENOENT|spawn tailscale/i.test(msg)) {
    console.error('[funnel:web] Install Tailscale CLI and ensure `tailscale` is on PATH.')
  }
  process.exit(1)
}
