/**
 * Cross-platform Playwright trace artifact resolution (trace.zip, .trace, .network).
 */
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

/**
 * @param {string} filePath
 * @returns {string[]}
 */
export function readNdjsonLines(filePath) {
  const raw = fs.readFileSync(filePath, 'utf8').trim()
  if (!raw) {
    return []
  }
  return raw.split('\n').filter(Boolean)
}

/**
 * @param {string} dir
 * @param {string} suffix
 * @returns {string | null}
 */
function findFirstFileWithSuffix(dir, suffix) {
  const entries = fs.readdirSync(dir, { withFileTypes: true })
  for (const entry of entries) {
    const full = path.join(dir, entry.name)
    if (entry.isFile() && entry.name.endsWith(suffix)) {
      return full
    }
    if (entry.isDirectory()) {
      const nested = findFirstFileWithSuffix(full, suffix)
      if (nested) {
        return nested
      }
    }
  }
  return null
}

/**
 * @param {string} zipPath
 * @returns {{ dir: string; cleanup: () => void }}
 */
export function extractTraceZip(zipPath) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pw-trace-'))
  const quotedZip = zipPath.replace(/'/g, "''")
  const quotedDir = dir.replace(/'/g, "''")
  if (process.platform === 'win32') {
    const result = spawnSync(
      'powershell',
      ['-NoProfile', '-Command', `Expand-Archive -Force -Path '${quotedZip}' -DestinationPath '${quotedDir}'`],
      { stdio: 'pipe', windowsHide: true },
    )
    if (result.status !== 0) {
      fs.rmSync(dir, { recursive: true, force: true })
      throw new Error(`Expand-Archive failed for ${zipPath}`)
    }
  } else {
    const result = spawnSync('unzip', ['-o', zipPath, '-d', dir], { stdio: 'pipe' })
    if (result.status !== 0) {
      fs.rmSync(dir, { recursive: true, force: true })
      throw new Error(`unzip failed for ${zipPath}`)
    }
  }
  return {
    dir,
    cleanup: () => {
      fs.rmSync(dir, { recursive: true, force: true })
    },
  }
}

/**
 * @param {string} inputPath
 * @returns {{ tracePath: string | null; networkPath: string | null; cleanup: () => void; sourceLabel: string }}
 */
export function resolveTraceArtifacts(inputPath) {
  const resolved = path.resolve(inputPath)
  if (!fs.existsSync(resolved)) {
    throw new Error(`Trace input not found: ${resolved}`)
  }

  const stat = fs.statSync(resolved)
  if (stat.isFile() && resolved.endsWith('.zip')) {
    const { dir, cleanup } = extractTraceZip(resolved)
    return {
      tracePath: findFirstFileWithSuffix(dir, '.trace'),
      networkPath: findFirstFileWithSuffix(dir, '.network'),
      cleanup,
      sourceLabel: resolved,
    }
  }

  if (stat.isFile() && resolved.endsWith('.trace')) {
    const networkCandidate = resolved.replace(/\.trace$/, '.network')
    return {
      tracePath: resolved,
      networkPath: fs.existsSync(networkCandidate) ? networkCandidate : null,
      cleanup: () => {},
      sourceLabel: resolved,
    }
  }

  if (stat.isFile() && resolved.endsWith('.network')) {
    const traceCandidate = resolved.replace(/\.network$/, '.trace')
    return {
      tracePath: fs.existsSync(traceCandidate) ? traceCandidate : null,
      networkPath: resolved,
      cleanup: () => {},
      sourceLabel: resolved,
    }
  }

  if (stat.isDirectory()) {
    return {
      tracePath: findFirstFileWithSuffix(resolved, '.trace'),
      networkPath: findFirstFileWithSuffix(resolved, '.network'),
      cleanup: () => {},
      sourceLabel: resolved,
    }
  }

  throw new Error(`Unsupported trace input: ${resolved}`)
}

/**
 * Newest trace.zip under Playwright output (default test-results).
 * @param {string} [rootDir]
 * @returns {string | null}
 */
export function findNewestTraceZip(rootDir) {
  const base = path.resolve(rootDir || path.join(process.cwd(), 'test-results'))
  if (!fs.existsSync(base)) {
    return null
  }

  /** @type {{ file: string; mtimeMs: number }[]} */
  const hits = []

  /** @param {string} dir */
  function walk(dir) {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name)
      if (entry.isDirectory()) {
        walk(full)
        continue
      }
      if (entry.name === 'trace.zip') {
        hits.push({ file: full, mtimeMs: fs.statSync(full).mtimeMs })
      }
    }
  }

  walk(base)
  hits.sort((a, b) => b.mtimeMs - a.mtimeMs)
  return hits[0]?.file ?? null
}
