/**
 * Ensures the manifest-driven interface proxy validator exits 0 (locks backend ↔ uniswap GraphQL alignment).
 */
import { spawnSync } from 'node:child_process'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from '@jest/globals'

const __dirname = dirname(fileURLToPath(import.meta.url))
const backendRoot = join(__dirname, '..', '..', '..', '..')
const script = join(backendRoot, 'scripts', 'validate-interface-proxied-operations.mjs')

describe('interface proxied operations manifest', () => {
  it('validate-interface-proxied-operations.mjs exits 0', () => {
    const r = spawnSync(process.execPath, [script], {
      cwd: backendRoot,
      encoding: 'utf8',
    })
    if (r.status !== 0) {
      // eslint-disable-next-line no-console
      console.error(r.stdout || '', r.stderr || '')
    }
    expect(r.status).toBe(0)
  })
})
