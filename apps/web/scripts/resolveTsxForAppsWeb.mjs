/**
 * Resolve `tsx` ESM hook for Node scripts under apps/web (monorepo: backend workspace ships tsx).
 */
import { existsSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
/** scripts/ → apps/web → apps → monorepo root */
const repoRoot = path.resolve(__dirname, '..', '..', '..')

const esmCandidates = [
  path.join(repoRoot, 'backend', 'node_modules', 'tsx', 'dist', 'esm', 'index.mjs'),
  path.join(repoRoot, 'node_modules', 'tsx', 'dist', 'esm', 'index.mjs'),
]

const cliCandidates = [
  path.join(repoRoot, 'backend', 'node_modules', 'tsx', 'dist', 'cli.mjs'),
  path.join(repoRoot, 'node_modules', 'tsx', 'dist', 'cli.mjs'),
]

export function resolveTsxEsmEntry() {
  const found = esmCandidates.find((p) => existsSync(p))
  if (!found) {
    throw new Error(
      '[resolveTsxForAppsWeb] tsx not found. Run `yarn install` (backend workspace includes tsx).',
    )
  }
  return found
}

/** Prefer CLI on Windows (avoids `--import` file:// + ESM cycle issues). */
export function resolveTsxCliEntry() {
  const found = cliCandidates.find((p) => existsSync(p))
  if (!found) {
    throw new Error(
      '[resolveTsxForAppsWeb] tsx CLI not found. Run `yarn install` (backend workspace includes tsx).',
    )
  }
  return found
}

export function resolveAppsWebDir() {
  return path.join(repoRoot, 'apps', 'web')
}

export function resolveRepoRoot() {
  return repoRoot
}
