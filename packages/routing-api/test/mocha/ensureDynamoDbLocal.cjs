'use strict'

/**
 * dynamodb-local only checks JAR existence, not integrity.
 * A truncated download leaves a corrupt DynamoDBLocal.jar and forever skips reinstall.
 * Validate ZIP central directory; wipe install dir when corrupt so launch() re-downloads.
 */
const fs = require('fs')
const os = require('os')
const path = require('path')
const { spawnSync } = require('child_process')

function getInstallPath() {
  try {
    const DDBLocal = require('dynamodb-local')
    // package keeps Config private; default matches dynamodb-local/index.js
    void DDBLocal
  } catch {
    /* ignore */
  }
  return process.env.DYNAMODB_LOCAL_PATH || path.join(os.tmpdir(), 'dynamodb-local')
}

function isValidJar(jarPath) {
  if (!fs.existsSync(jarPath)) return false
  const st = fs.statSync(jarPath)
  // Official DynamoDBLocal.jar is typically >10MB; tiny/zero files are always corrupt.
  if (st.size < 1_000_000) return false
  try {
    // Prefer jar tf (fast integrity); fall back to zip magic + EOCD heuristic via PowerShell unavailable in cross-platform — use Node buffer EOCD scan.
    const fd = fs.openSync(jarPath, 'r')
    try {
      const size = st.size
      const readLen = Math.min(65536, size)
      const buf = Buffer.alloc(readLen)
      fs.readSync(fd, buf, 0, readLen, size - readLen)
      // End of central directory signature 0x06054b50
      for (let i = buf.length - 22; i >= 0; i--) {
        if (buf[i] === 0x50 && buf[i + 1] === 0x4b && buf[i + 2] === 0x05 && buf[i + 3] === 0x06) {
          return true
        }
      }
      return false
    } finally {
      fs.closeSync(fd)
    }
  } catch {
    return false
  }
}

function rmrf(dir) {
  fs.rmSync(dir, { recursive: true, force: true })
}

function ensureDynamoDbLocalInstall() {
  const installPath = getInstallPath()
  const jarPath = path.join(installPath, 'DynamoDBLocal.jar')

  try {
    const DDBLocal = require('dynamodb-local')
    if (typeof DDBLocal.configureInstaller === 'function') {
      DDBLocal.configureInstaller({ installPath })
    }
  } catch {
    /* ignore */
  }

  if (isValidJar(jarPath)) {
    return
  }

  if (fs.existsSync(installPath)) {
    process.stderr.write(
      `[dynamodb-local] corrupt or incomplete install at ${installPath} — removing for re-download\n`,
    )
    rmrf(installPath)
  }

  // Optional: pre-fetch with curl when available (often more reliable than Node https on Windows).
  const url =
    process.env.DYNAMODB_LOCAL_DOWNLOAD_URL ||
    'https://s3-us-west-2.amazonaws.com/dynamodb-local/dynamodb_local_latest.tar.gz'
  const curl = spawnSync('curl', ['-L', '--retry', '3', '--retry-delay', '2', '-f', '-o', path.join(os.tmpdir(), 'dynamodb_local_prefetch.tar.gz'), url], {
    encoding: 'utf8',
    shell: process.platform === 'win32',
  })
  if (curl.status === 0) {
    const tg = path.join(os.tmpdir(), 'dynamodb_local_prefetch.tar.gz')
    fs.mkdirSync(installPath, { recursive: true })
    const tar = spawnSync('tar', ['-xzf', tg, '-C', installPath], { encoding: 'utf8', shell: process.platform === 'win32' })
    if (tar.status === 0 && isValidJar(jarPath)) {
      process.stderr.write(`[dynamodb-local] prefetched OK → ${jarPath}\n`)
      return
    }
    process.stderr.write(
      `[dynamodb-local] prefetch extract failed; falling back to dynamodb-local installer (${tar.stderr || tar.error || ''})\n`,
    )
    rmrf(installPath)
  }
}

ensureDynamoDbLocalInstall()

module.exports = { ensureDynamoDbLocalInstall, isValidJar, getInstallPath }
