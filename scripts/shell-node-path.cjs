#!/usr/bin/env node
/**
 * Resolve a Node install directory to prepend to PATH (repo + CI + shell profiles).
 *
 * Contract: print exactly ONE line to stdout — absolute directory containing the
 * Node binary, or empty. No banners / JSON / logs on stdout (Cursor hooks parse stdio).
 *
 * Optional: set UNISWAP_OFFICIAL_NODE_HOME to a directory that contains node (or node.exe).
 */
'use strict'

const fs = require('fs')
const path = require('path')

const nodeBin = process.platform === 'win32' ? 'node.exe' : 'node'

const candidates = [
  process.env.UNISWAP_OFFICIAL_NODE_HOME,
  'D:\\tools\\node-v22.13.1-win-x64',
  'D:\\tools\\node-v18.19.1-win-x64',
  path.join(process.env.ProgramFiles || 'C:\\Program Files', 'nodejs'),
  path.join(process.env.LOCALAPPDATA || '', 'Programs', 'node'),
  '/opt/homebrew/bin',
  '/usr/local/bin',
].filter(Boolean)

let out = ''
for (const root of candidates) {
  const exe = path.join(root, nodeBin)
  try {
    if (fs.existsSync(exe)) {
      out = path.resolve(root)
      break
    }
  } catch {
    // ignore
  }
}
process.stdout.write(out.endsWith(path.sep) ? out.slice(0, -1) : out)
