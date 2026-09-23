/**
 * Run forge with Windows-friendly resolution and optional log capture (Turbo UTF-8 safe).
 */
const path = require('path')
const fs = require('fs')
const { spawnSync } = require('child_process')
const { getForgePath } = require('./forge-path.cjs')

const PKG_LABEL = 'permit2-sdk'

function runForge({ args, cwd, logFile, env = process.env, successMessage }) {
  const pkgDir = path.resolve(__dirname, '..')
  const workDir = cwd ? path.resolve(cwd) : pkgDir
  const logPath = logFile ? path.join(pkgDir, logFile) : null
  const forgePath = getForgePath()
  const isWin = process.platform === 'win32'

  if (!forgePath) {
    process.stderr.write(
      `${PKG_LABEL}: forge not found. Install Foundry (https://book.getfoundry.sh) or set FOUNDRY_BIN.\n`
    )
    process.exit(1)
  }

  let result
  if (logPath) {
    result = spawnSync(forgePath, args, {
      cwd: workDir,
      stdio: ['ignore', 'pipe', 'pipe'],
      windowsHide: isWin,
      env,
    })
    const out = (result.stdout || Buffer.alloc(0)).toString('binary')
    const err = (result.stderr || Buffer.alloc(0)).toString('binary')
    fs.writeFileSync(logPath, out + err, 'binary')
  } else {
    result = spawnSync(forgePath, args, {
      cwd: workDir,
      stdio: 'inherit',
      windowsHide: isWin,
      env,
    })
  }

  if (result.status !== 0) {
    if (logPath) {
      process.stderr.write(`${PKG_LABEL}: forge ${args.join(' ')} failed. See ${logFile}\n`)
    }
    process.exit(result.status ?? 1)
  }

  if (successMessage) {
    process.stdout.write(`${successMessage}\n`)
  }
}

module.exports = { runForge }
