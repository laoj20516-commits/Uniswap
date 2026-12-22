/**
 * Pre-build CRA production bundle for Playwright E2E (outside webServer timeout).
 * Pair with PLAYWRIGHT_REUSE_PRODUCTION_BUILD=1 so `start-frontend-production-e2e.mjs` only serves static assets.
 */
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { buildProductionE2eEnv } from './production-e2e-build-env.mjs'
import { resolveNodePackageScript } from './e2e-process-utils.mjs'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const webAppRoot = path.resolve(__dirname, '..')
const buildDir = path.join(webAppRoot, 'build')
const buildIndexPath = path.join(buildDir, 'index.html')

function pathExists(targetPath) {
  try {
    fs.accessSync(targetPath)
    return true
  } catch {
    return false
  }
}

/** Brief pause between Windows delete retries (sync). */
function pauseMs(ms) {
  if (process.platform !== 'win32') {
    return
  }
  spawnSync('cmd.exe', ['/d', '/s', '/c', 'ping', '127.0.0.1', '-n', String(Math.max(2, Math.ceil(ms / 500)))], {
    stdio: 'ignore',
    windowsHide: true,
  })
}

/**
 * Windows: stale `build/web` (logo sync cache) + file locks → ENOTEMPTY / EPERM.
 * Tries rmSync → rmdir → robocopy mirror → PowerShell → rename-with-retry.
 *
 * @param {string} targetDir
 * @returns {boolean} true when target is gone
 */
function removePathRobust(targetDir) {
  if (!pathExists(targetDir)) {
    return true
  }

  try {
    fs.rmSync(targetDir, { recursive: true, force: true, maxRetries: 15, retryDelay: 300 })
    if (!pathExists(targetDir)) {
      return true
    }
  } catch {
    // fall through
  }

  if (process.platform === 'win32') {
    spawnSync('cmd.exe', ['/d', '/s', '/c', 'rmdir', '/s', '/q', targetDir], {
      stdio: 'ignore',
      windowsHide: true,
    })
    if (!pathExists(targetDir)) {
      return true
    }

    const emptyDir = path.join(path.dirname(targetDir), `.empty-delete-${Date.now()}`)
    try {
      fs.mkdirSync(emptyDir, { recursive: true })
      spawnSync(
        'robocopy',
        [emptyDir, targetDir, '/mir', '/njh', '/njs', '/ndl', '/nc', '/ns', '/np', '/r:1', '/w:1'],
        { stdio: 'ignore', windowsHide: true },
      )
    } finally {
      try {
        fs.rmSync(emptyDir, { recursive: true, force: true })
      } catch {
        spawnSync('cmd.exe', ['/d', '/s', '/c', 'rmdir', '/s', '/q', emptyDir], {
          stdio: 'ignore',
          windowsHide: true,
        })
      }
    }
    spawnSync('cmd.exe', ['/d', '/s', '/c', 'rmdir', '/s', '/q', targetDir], {
      stdio: 'ignore',
      windowsHide: true,
    })
    if (!pathExists(targetDir)) {
      return true
    }

    const psPath = targetDir.replace(/'/g, "''")
    spawnSync(
      'powershell.exe',
      [
        '-NoProfile',
        '-Command',
        `Remove-Item -LiteralPath '${psPath}' -Recurse -Force -ErrorAction SilentlyContinue`,
      ],
      { stdio: 'ignore', windowsHide: true },
    )
    if (!pathExists(targetDir)) {
      return true
    }
  }

  for (let attempt = 0; attempt < 5 && pathExists(targetDir); attempt++) {
    try {
      fs.renameSync(targetDir, `${targetDir}.stale-${Date.now()}`)
      return true
    } catch {
      pauseMs(400)
    }
  }

  return !pathExists(targetDir)
}

function prepareCleanBuildDir(targetDir) {
  const webMirrorDir = path.join(targetDir, 'web')
  if (pathExists(webMirrorDir)) {
    const removed = removePathRobust(webMirrorDir)
    if (!removed) {
      console.warn(`[build-production-e2e] could not fully remove ${webMirrorDir}; continuing…`)
    }
  }

  if (!pathExists(targetDir)) {
    return
  }

  const removed = removePathRobust(targetDir)
  if (removed) {
    return
  }

  if (!pathExists(buildIndexPath)) {
    console.error(
      `[build-production-e2e] could not remove locked build dir: ${targetDir}\n` +
        'Close processes using apps/web/build (IDE, static server, antivirus) and retry.',
    )
    process.exit(1)
  }

  console.warn(`[build-production-e2e] locked build dir kept (existing index.html will be overwritten)`)
}

prepareCleanBuildDir(buildDir)

const cracoCli = resolveNodePackageScript(webAppRoot, '@craco/craco', 'dist/bin/craco.js')
const build = spawnSync(cracoCli.command, [...cracoCli.args, 'build'], {
  cwd: webAppRoot,
  env: buildProductionE2eEnv(),
  stdio: 'inherit',
})

if (build.status !== 0) {
  process.exit(build.status ?? 1)
}

if (!fs.existsSync(buildIndexPath)) {
  console.error(`[build-production-e2e] Missing ${buildIndexPath} after craco build`)
  process.exit(1)
}

console.log(`[build-production-e2e] OK — ${buildIndexPath}`)
