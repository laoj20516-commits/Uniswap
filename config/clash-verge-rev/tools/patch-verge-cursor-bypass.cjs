#!/usr/bin/env node
/**
 * Fix Cursor Chat/Agent behind Clash Verge **system proxy**: WinINet still uses 127.0.0.1:mixed-port
 * unless hosts are in **Proxy bypass**. Mihomo DIRECT rules do not remove that hop.
 *
 * Windows: Clash Verge merges default bypass + custom with a **comma** between segments (see
 * clash-verge-rev `sysopt.rs::get_bypass`). WinINet expects a **semicolon-separated** ProxyOverride
 * list; that comma can break parsing of custom entries — so on Windows we default to
 * **`use_default_bypass: false`** and write one full semicolon-separated list (Verge defaults +
 * Cursor hosts). Override with `PATCH_VERGE_CURSOR_BYPASS_LEGACY=1` for old append-only behavior.
 *
 * Usage:
 *   node config/clash-verge-rev/tools/patch-verge-cursor-bypass.cjs
 *
 * **Quit Clash Verge completely** before running (otherwise Verge may overwrite verge.yaml on exit
 * with in-memory `system_proxy_bypass: null`). Then start Verge → toggle 系统代理 off/on → restart Cursor.
 *
 * Env:
 *   VERGE_YAML_PATH — override path to verge.yaml
 *   PATCH_VERGE_CURSOR_BYPASS_LEGACY=1 — only append Cursor tokens; keep use_default_bypass as-is
 */
'use strict'

const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')

/** Same entries as Verge `DEFAULT_BYPASS` on Windows (semicolons). */
const WINDOWS_DEFAULT_BYPASS_PARTS = [
  'localhost',
  '127.*',
  '192.168.*',
  '10.*',
  '172.16.*',
  '172.17.*',
  '172.18.*',
  '172.19.*',
  '172.20.*',
  '172.21.*',
  '172.22.*',
  '172.23.*',
  '172.24.*',
  '172.25.*',
  '172.26.*',
  '172.27.*',
  '172.28.*',
  '172.29.*',
  '172.30.*',
  '172.31.*',
]

const CURSOR_BYPASS_PARTS = [
  'api2.cursor.sh',
  'api3.cursor.sh',
  'api4.cursor.sh',
  'agent.api5.cursor.sh',
  'repo42.cursor.sh',
  'authenticator.cursor.sh',
  '*.cursor.sh',
  '*.cursor.com',
  '*.cursorapi.com',
]

function defaultVergeYamlPath() {
  const h = os.homedir()
  if (process.platform === 'win32') {
    return path.join(h, 'AppData', 'Roaming', 'io.github.clash-verge-rev.clash-verge-rev', 'verge.yaml')
  }
  if (process.platform === 'darwin') {
    return path.join(h, 'Library', 'Application Support', 'io.github.clash-verge-rev.clash-verge-rev', 'verge.yaml')
  }
  const xdg = process.env.XDG_CONFIG_HOME || path.join(h, '.config')
  return path.join(xdg, 'io.github.clash-verge-rev.clash-verge-rev', 'verge.yaml')
}

function parseExistingBypass(rawLineValue) {
  if (rawLineValue == null) return []
  const s = String(rawLineValue).trim()
  if (s === '' || s === 'null' || s === '~') return []
  const unquoted = s.replace(/^["']|["']$/g, '').trim()
  if (!unquoted) return []
  return unquoted
    .split(/[;,]+/)
    .map((x) => x.trim())
    .filter(Boolean)
}

function mergeDedupe(parts) {
  const out = []
  const seen = new Set()
  for (const p of parts) {
    const k = p.toLowerCase()
    if (seen.has(k)) continue
    seen.add(k)
    out.push(p)
  }
  return out
}

function buildWindowsStandaloneBypass(existingTokens) {
  return mergeDedupe([...WINDOWS_DEFAULT_BYPASS_PARTS, ...existingTokens, ...CURSOR_BYPASS_PARTS]).join(';')
}

function buildLegacyAppendBypass(existingTokens) {
  return mergeDedupe([...existingTokens, ...CURSOR_BYPASS_PARTS]).join(';')
}

function replaceLine(text, key, valueYamlScalar) {
  const re = new RegExp(`^${key}:\\s.*$`, 'm')
  if (re.test(text)) return text.replace(re, `${key}: ${valueYamlScalar}`)
  return text
}

function main() {
  const yamlPath = process.env.VERGE_YAML_PATH
    ? path.resolve(String(process.env.VERGE_YAML_PATH).trim())
    : defaultVergeYamlPath()

  if (!fs.existsSync(yamlPath)) {
    console.error(`verge.yaml not found: ${yamlPath}`)
    process.exit(1)
  }

  const legacy =
    process.env.PATCH_VERGE_CURSOR_BYPASS_LEGACY === '1' ||
    process.env.PATCH_VERGE_CURSOR_BYPASS_LEGACY === 'true'

  let text = fs.readFileSync(yamlPath, 'utf8')
  const reBypass = /^system_proxy_bypass:\s*(.*)$/m
  const m = text.match(reBypass)
  const previous = m ? parseExistingBypass(m[1]) : []

  let merged
  if (process.platform === 'win32' && !legacy) {
    merged = buildWindowsStandaloneBypass(previous)
    text = replaceLine(text, 'system_proxy_bypass', JSON.stringify(merged))
    text = replaceLine(text, 'use_default_bypass', 'false')
  } else {
    merged = buildLegacyAppendBypass(previous)
    text = replaceLine(text, 'system_proxy_bypass', JSON.stringify(merged))
  }

  if (!/^system_proxy_bypass:\s/m.test(text)) {
    const anchor = /^use_default_bypass:\s*.+$/m
    if (anchor.test(text)) {
      text = text.replace(anchor, (line) => `${line}\nsystem_proxy_bypass: ${JSON.stringify(merged)}`)
    } else {
      text += `\nsystem_proxy_bypass: ${JSON.stringify(merged)}\n`
    }
  }

  fs.writeFileSync(yamlPath, text, 'utf8')
  console.log(`Patched ${yamlPath}`)
  if (process.platform === 'win32' && !legacy) {
    console.log('  Mode: Windows standalone bypass (use_default_bypass: false; single semicolon list).')
  } else {
    console.log('  Mode: append Cursor tokens only (legacy or non-Windows).')
  }
  console.log(`  Cursor entries: ${CURSOR_BYPASS_PARTS.join('; ')}`)
  console.log('  Quit Verge → run this script → start Verge → toggle 系统代理 → restart Cursor.')
}

main()
