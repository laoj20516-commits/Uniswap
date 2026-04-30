/**
 * Ensures the manifest-driven interface proxy validator exits 0 (locks backend ↔ uniswap GraphQL alignment).
 */
import { spawnSync } from 'node:child_process'
import { join } from 'node:path'
import { describe, expect, it } from '@jest/globals'

/** Jest cwd 为 backend/（见 jest roots） */
const backendRoot = process.cwd()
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
