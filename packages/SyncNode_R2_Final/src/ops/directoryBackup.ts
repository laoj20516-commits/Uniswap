import { createHash } from 'node:crypto'
import { cpSync, existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative, sep } from 'node:path'

export interface DirectoryManifestEntry {
  path: string
  bytes: number
  sha256: string
}

export interface DirectoryManifest {
  files: number
  bytes: number
  entries: DirectoryManifestEntry[]
  /** SHA-256 over the sorted `path␀bytes␀sha256` lines. */
  digest: string
}

function listFiles(root: string, dir: string, out: string[]): void {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name)
    const stat = statSync(path)
    if (stat.isDirectory()) listFiles(root, path, out)
    else if (stat.isFile()) out.push(relative(root, path))
    else throw new Error(`BACKUP_UNSUPPORTED_ENTRY:${relative(root, path).split(sep).join('/')}`)
  }
}

/** Every regular file under `dir` with its size and SHA-256, in a stable order. */
export function directoryManifest(dir: string): DirectoryManifest {
  const files: string[] = []
  listFiles(dir, dir, files)
  const entries = files
    .map((file) => {
      const content = readFileSync(join(dir, file))
      return { path: file.split(sep).join('/'), bytes: content.length, sha256: createHash('sha256').update(content).digest('hex') }
    })
    .sort((left, right) => (left.path < right.path ? -1 : left.path > right.path ? 1 : 0))
  const digest = createHash('sha256')
  for (const entry of entries) digest.update(`${entry.path}\0${entry.bytes}\0${entry.sha256}\n`)
  return { files: entries.length, bytes: entries.reduce((sum, entry) => sum + entry.bytes, 0), entries, digest: digest.digest('hex') }
}

/** Differences of `actual` against `expected`: `MISSING:`, `EXTRA:` or `CONTENT:` per path. */
export function compareManifests(expected: DirectoryManifest, actual: DirectoryManifest): string[] {
  const want = new Map(expected.entries.map((entry) => [entry.path, entry]))
  const have = new Map(actual.entries.map((entry) => [entry.path, entry]))
  const differences: string[] = []
  for (const [path, entry] of want) {
    const other = have.get(path)
    if (other === undefined) differences.push(`MISSING:${path}`)
    else if (other.bytes !== entry.bytes || other.sha256 !== entry.sha256) differences.push(`CONTENT:${path}`)
  }
  for (const path of have.keys()) if (!want.has(path)) differences.push(`EXTRA:${path}`)
  return differences
}

/**
 * Copies `source` to a new `destination` and proves the copy file by file. The source is hashed before
 * and after the copy: any change in between means something wrote to it during the backup, and the
 * backup is refused. Take it while nothing holds the database open.
 */
export function backupDirectory(
  source: string,
  destination: string,
  copyTree: (from: string, to: string) => void = (from, to) => cpSync(from, to, { recursive: true, errorOnExist: true }),
): DirectoryManifest {
  if (existsSync(destination)) throw new Error('BACKUP_EXISTS')
  const before = directoryManifest(source)
  copyTree(source, destination)
  const after = directoryManifest(source)
  if (compareManifests(before, after).length > 0) throw new Error('BACKUP_SOURCE_CHANGED')
  const copy = directoryManifest(destination)
  const differences = compareManifests(before, copy)
  if (differences.length > 0) throw new Error(`BACKUP_MISMATCH:${differences.slice(0, 5).join(',')}`)
  return before
}
