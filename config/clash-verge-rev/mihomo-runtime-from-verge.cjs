/**
 * Resolve Mihomo REST / mixed-port (and optional port / socks-port / bind-address) from Clash Verge Rev
 * on-disk `config.yaml` / `clash-verge.yaml` **header** (first ~96 KiB). No secrets committed to the repo.
 *
 * - Keys may appear in **any order** (real Verge `config.yaml` often has `mixed-port` before `external-controller`).
 * - Supports quoted scalars, inline `#` comments, and `external-controller: http(s)://host:port`.
 * - `MIHOMO_*` env vars always win if already set.
 * - `VERGE_MIHOMO_CONFIG_PATH`: absolute path to a Verge/Mihomo yaml to read instead of default candidates.
 *
 * @module
 */
'use strict'

const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')

const READ_BYTES = 96 * 1024

/**
 * @param {string} text full or prefix yaml text
 * @param {string} key yaml key at document root (e.g. external-controller)
 * @returns {string | null} raw scalar after stripping quotes and inline comments
 */
function parseRootScalar(text, key) {
  const re = new RegExp(`^\\s*${escapeRegExp(key)}:\\s*(.+)\\s*$`, 'im')
  const m = text.match(re)
  if (!m) return null
  let v = String(m[1]).trim()
  if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) {
    v = v.slice(1, -1).trim()
  }
  v = v.split('#')[0].trim()
  return v === '' ? null : v
}

function escapeRegExp(s) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

/**
 * @param {string} text
 * @param {string} key
 * @returns {number | null}
 */
function parseRootPort(text, key) {
  const s = parseRootScalar(text, key)
  if (s == null) return null
  const n = parseInt(String(s).replace(/\s+/g, ''), 10)
  return Number.isFinite(n) ? n : null
}

/**
 * Normalize external-controller value to `http(s)://host:port` for REST client.
 * @param {string} raw
 * @returns {string | null}
 */
function normalizeControllerUrl(raw) {
  if (!raw) return null
  const h = String(raw).trim()
  if (/^https?:\/\//i.test(h)) return h.replace(/\/$/, '')
  if (h === '*:0' || h === '0') return null
  const mStar = h.match(/^\*:(\d+)$/)
  if (mStar) return `http://127.0.0.1:${mStar[1]}`
  const m4 = h.match(/^0\.0\.0\.0:(\d+)$/)
  if (m4) return `http://127.0.0.1:${m4[1]}`
  const m6r = h.match(/^\[::\]:(\d+)$/)
  if (m6r) return `http://127.0.0.1:${m6r[1]}`
  const m61 = h.match(/^\[::1\]:(\d+)$/)
  if (m61) return `http://[::1]:${m61[1]}`
  if (/^[\d.]+:\d+$/.test(h)) return `http://${h}`
  return `http://${h}`.replace(/\/$/, '')
}

/**
 * Host for mixed-port / port HTTP client on loopback (Verge binds * but tests call locally).
 * @param {string | null} bindRaw
 */
function loopbackForBind(bindRaw) {
  if (!bindRaw) return '127.0.0.1'
  const b = String(bindRaw).trim().replace(/^['"]|['"]$/g, '')
  if (b === '' || b === '*' || b === '0.0.0.0' || b === '::' || b === '[::]' || b === '[::1]') return '127.0.0.1'
  return b
}

/**
 * @param {string} text yaml prefix
 * @returns {{ controller: string, mixedPort: number, port: number | null, socksPort: number | null, secret: string | null, bindHost: string, sourcePath: string } | null}
 */
function parseVergeHeadFromText(text, sourcePath) {
  const mixedPort = parseRootPort(text, 'mixed-port')
  const ecRaw = parseRootScalar(text, 'external-controller')
  if (!ecRaw || mixedPort == null) return null
  const controller = normalizeControllerUrl(ecRaw)
  if (!controller) return null

  const bindRaw = parseRootScalar(text, 'bind-address')
  const bindHost = loopbackForBind(bindRaw)

  const secret = parseRootScalar(text, 'secret')
  const port = parseRootPort(text, 'port')
  const socksPort = parseRootPort(text, 'socks-port')

  return {
    controller,
    mixedPort,
    port,
    socksPort,
    secret: secret || null,
    bindHost,
    sourcePath,
  }
}

/** @returns {string[]} */
function vergeConfigCandidates() {
  const override = process.env.VERGE_MIHOMO_CONFIG_PATH
  if (override && String(override).trim()) {
    return [path.resolve(String(override).trim())]
  }
  const h = os.homedir()
  const list = []
  if (process.platform === 'win32') {
    list.push(
      path.join(h, 'AppData', 'Roaming', 'io.github.clash-verge-rev.clash-verge-rev', 'config.yaml'),
      path.join(h, 'AppData', 'Roaming', 'io.github.clash-verge-rev.clash-verge-rev', 'clash-verge.yaml'),
    )
  } else if (process.platform === 'darwin') {
    list.push(
      path.join(h, 'Library', 'Application Support', 'io.github.clash-verge-rev.clash-verge-rev', 'config.yaml'),
      path.join(h, 'Library', 'Application Support', 'io.github.clash-verge-rev.clash-verge-rev', 'clash-verge.yaml'),
    )
  } else {
    const xdg = process.env.XDG_CONFIG_HOME || path.join(h, '.config')
    list.push(
      path.join(xdg, 'io.github.clash-verge-rev.clash-verge-rev', 'config.yaml'),
      path.join(xdg, 'io.github.clash-verge-rev.clash-verge-rev', 'clash-verge.yaml'),
    )
  }
  return list
}

/** @returns {ReturnType<typeof parseVergeHeadFromText> | null} */
function readVergeRuntime() {
  for (const p of vergeConfigCandidates()) {
    try {
      if (!fs.existsSync(p)) continue
      const st = fs.statSync(p)
      const fd = fs.openSync(p, 'r')
      try {
        const buf = Buffer.alloc(Math.min(READ_BYTES, st.size))
        const n = fs.readSync(fd, buf, 0, buf.length, 0)
        const text = buf.subarray(0, n).toString('utf8')
        const parsed = parseVergeHeadFromText(text, p)
        if (parsed) return parsed
      } finally {
        fs.closeSync(fd)
      }
    } catch {
      /* try next */
    }
  }
  return null
}

/**
 * Apply Verge-discovered values to `process.env` only when unset (respect explicit overrides).
 * @returns {ReturnType<typeof parseVergeHeadFromText> | null}
 */
function applyVergeRuntimeToEnv() {
  const rt = readVergeRuntime()
  if (!rt) return null
  if (!process.env.MIHOMO_EXTERNAL_CONTROLLER) process.env.MIHOMO_EXTERNAL_CONTROLLER = rt.controller
  if (!process.env.MIHOMO_MIXED_PROXY) process.env.MIHOMO_MIXED_PROXY = `http://${rt.bindHost}:${rt.mixedPort}`
  if (!process.env.MIHOMO_SECRET && rt.secret) process.env.MIHOMO_SECRET = rt.secret
  if (rt.port != null && !process.env.MIHOMO_HTTP_PORT) process.env.MIHOMO_HTTP_PORT = String(rt.port)
  if (rt.socksPort != null && !process.env.MIHOMO_SOCKS_PORT) process.env.MIHOMO_SOCKS_PORT = String(rt.socksPort)
  if (!process.env.MIHOMO_BIND_HOST) process.env.MIHOMO_BIND_HOST = rt.bindHost
  return rt
}

/** @deprecated use parseVergeHeadFromText */
function parseVergeHead(text) {
  return parseVergeHeadFromText(text, '')
}

module.exports = {
  vergeConfigCandidates,
  parseRootScalar,
  parseVergeHeadFromText,
  parseVergeHead,
  readVergeRuntime,
  applyVergeRuntimeToEnv,
  normalizeControllerUrl,
  loopbackForBind,
}
