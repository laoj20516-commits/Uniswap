#!/usr/bin/env node
/**
 * Copy `profiles/Merge.yaml` + `profiles/Script.js` + `profiles/swmqCVqEyh6Z.js` into Clash Verge Rev's on-disk `profiles` folder
 * (same default as `sync-to-verge.ps1`). After run: Verge → refresh subscription / re-merge profile so Mihomo reloads rules.
 *
 * Usage:
 *   yarn sync:clash-verge-rev
 *   node config/clash-verge-rev/tools/sync-to-verge.cjs
 *   node .../sync-to-verge.cjs --dest="C:\\path\\to\\profiles"
 */
'use strict'

const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')

const FILES = ['Merge.yaml', 'swmqCVqEyh6Z.js', 'Script.js']

function defaultVergeProfilesDir() {
  const h = os.homedir()
  if (process.platform === 'win32') {
    return path.join(h, 'AppData', 'Roaming', 'io.github.clash-verge-rev.clash-verge-rev', 'profiles')
  }
  if (process.platform === 'darwin') {
    return path.join(h, 'Library', 'Application Support', 'io.github.clash-verge-rev.clash-verge-rev', 'profiles')
  }
  const xdg = process.env.XDG_CONFIG_HOME || path.join(h, '.config')
  return path.join(xdg, 'io.github.clash-verge-rev.clash-verge-rev', 'profiles')
}

function parseDestArg() {
  const a = process.argv.find((x) => x.startsWith('--dest='))
  if (!a) return null
  const v = a.slice('--dest='.length).trim().replace(/^["']|["']$/g, '')
  return v ? path.resolve(v) : null
}

function main() {
  const toolsDir = __dirname
  const clashDir = path.dirname(toolsDir)
  const srcDir = path.join(clashDir, 'profiles')
  const dest = parseDestArg() || defaultVergeProfilesDir()

  for (const f of FILES) {
    const from = path.join(srcDir, f)
    if (!fs.existsSync(from)) {
      console.error(`Missing source: ${from}`)
      process.exit(1)
    }
  }

  fs.mkdirSync(dest, { recursive: true })
  for (const f of FILES) {
    fs.copyFileSync(path.join(srcDir, f), path.join(dest, f))
  }

  console.log(`Synced ${FILES.join(' + ')} -> ${dest}`)
  console.log(
    'Verge: open the profile that uses this script → refresh subscription (or toggle merge) so Mihomo reloads. ' +
      'First-time: 订阅/配置 → 脚本 / Merge → pick Script.js or swmqCVqEyh6Z.js under profiles (path shown above).',
  )
}

main()
