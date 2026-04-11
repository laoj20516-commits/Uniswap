/**
 * Runtime read of mirrored Uniswap Data API operation documents (see `manifest.json`).
 * Hot paths (e.g. TokenPrice upstream) should keep using generated inlined strings from
 * `generate-backend-token-price-query` to avoid per-request disk I/O and to survive minimal deploy layouts.
 */
import { readFileSync } from 'node:fs'
import { dirname, join, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = dirname(fileURLToPath(import.meta.url))
const MIRROR_ROOT = resolve(join(__dirname, 'uniswap-data-api-mirror'))

function assertInsideMirror(resolvedFile: string): void {
  const rel = relative(MIRROR_ROOT, resolvedFile)
  if (rel.startsWith('..') || rel === '') {
    throw new Error(`readUniswapDataApiMirrorGraphql: path escapes mirror root: ${resolvedFile}`)
  }
}

/**
 * @param relativePosixPath - Path under `uniswap-data-api-mirror/` using `/`, e.g. `web/search.graphql`
 */
export function readUniswapDataApiMirrorGraphql(relativePosixPath: string): string {
  const rel = relativePosixPath.replace(/\\/g, '/').replace(/^\/+/, '')
  if (!rel.endsWith('.graphql') || rel.includes('..')) {
    throw new Error(`readUniswapDataApiMirrorGraphql: invalid relative path: ${relativePosixPath}`)
  }
  const abs = resolve(MIRROR_ROOT, ...rel.split('/'))
  assertInsideMirror(abs)
  return readFileSync(abs, 'utf8').trimEnd()
}
