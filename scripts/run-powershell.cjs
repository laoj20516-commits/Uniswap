#!/usr/bin/env node
const { spawnSync } = require('child_process')
const fs = require('fs')
const path = require('path')

const winSystemRoot = process.env.SystemRoot || 'C:\\Windows'
const absoluteCandidates = [
  path.join(winSystemRoot, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe'),
]
const commandCandidates = ['powershell.exe', 'powershell', 'pwsh.exe', 'pwsh']

const args = process.argv.slice(2)

function tryRun(cmd) {
  const result = spawnSync(cmd, args, { stdio: 'inherit', shell: false })
  if (result.error && result.error.code === 'ENOENT') {
    return false
  }
  process.exit(result.status ?? 0)
}

for (const cmd of absoluteCandidates) {
  if (fs.existsSync(cmd)) {
    tryRun(cmd)
  }
}

for (const cmd of commandCandidates) {
  if (tryRun(cmd) !== false) {
    process.exit(0)
  }
}

console.error(
  '[run-powershell] Cannot find PowerShell runtime. Tried powershell.exe/powershell/pwsh and Windows default path.'
)
process.exit(1)
