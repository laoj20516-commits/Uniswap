/**
 * DynamoDB Local spawns `java` without shell (see dynamodb-local/index.js).
 * On Windows that requires java.exe on PATH — shell-based checks are not enough.
 */
const fs = require('fs')
const path = require('path')
const { spawnSync } = require('child_process')

function javaSpawnWorks() {
  const r = spawnSync('java', ['-version'], { encoding: 'utf8' })
  return !r.error
}

function findWindowsJavaBin() {
  const roots = [
    path.join(process.env.ProgramFiles || 'C:\\Program Files', 'Eclipse Adoptium'),
    path.join(process.env['ProgramFiles(x86)'] || 'C:\\Program Files (x86)', 'Eclipse Adoptium'),
    path.join(process.env.ProgramFiles || 'C:\\Program Files', 'Java'),
  ]
  const candidates = []
  for (const root of roots) {
    if (!fs.existsSync(root)) continue
    for (const name of fs.readdirSync(root)) {
      if (!/^(jre|jdk)-/i.test(name)) continue
      const bin = path.join(root, name, 'bin')
      if (fs.existsSync(path.join(bin, 'java.exe'))) {
        candidates.push(bin)
      }
    }
  }
  candidates.sort()
  return candidates.length ? candidates[candidates.length - 1] : undefined
}

function ensureJavaOnPath() {
  if (javaSpawnWorks()) return

  const javaBin =
    process.platform === 'win32'
      ? findWindowsJavaBin()
      : process.env.JAVA_HOME
        ? path.join(process.env.JAVA_HOME, 'bin')
        : undefined

  if (!javaBin) {
    throw new Error(
      'Java not found for DynamoDB Local. Install Temurin JRE 17 or set JAVA_HOME / PATH, then retry.',
    )
  }

  process.env.JAVA_HOME = path.dirname(javaBin)
  const pathKey = process.platform === 'win32' ? 'Path' : 'PATH'
  if (!(`${process.env[pathKey] || ''};`).toLowerCase().includes(`${javaBin.toLowerCase()};`)) {
    process.env[pathKey] = `${javaBin}${path.delimiter}${process.env[pathKey] || ''}`
  }

  if (!javaSpawnWorks()) {
    throw new Error(`Java still not runnable after prepending ${javaBin}`)
  }
}

ensureJavaOnPath()
