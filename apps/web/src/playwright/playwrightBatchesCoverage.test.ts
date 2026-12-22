import fs from 'node:fs'
import path from 'node:path'

// eslint-disable-next-line @typescript-eslint/no-require-imports -- CJS batch map shared with Playwright runners
const e2eBatches = require('../../playwright/e2e-batches.cjs') as {
  listAllClassifiedE2eSpecs: () => string[]
  listDefaultClosedLoopBatchIds: () => string[]
  listE2eBatches: () => Array<{ id: string; specs: string[]; defaultClosedLoop?: boolean }>
  getE2eBatch: (id: string) => { id: string; specs: string[] } | undefined
}
const { listAllClassifiedE2eSpecs, listDefaultClosedLoopBatchIds, listE2eBatches, getE2eBatch } = e2eBatches

function walkE2eFiles(dir: string, acc: string[] = []): string[] {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) {
      walkE2eFiles(full, acc)
    } else if (entry.name.endsWith('.e2e.test.ts')) {
      acc.push(full.split(path.sep).join('/'))
    }
  }
  return acc
}

describe('e2e-batches closed-loop coverage', () => {
  it('should classify every Playwright e2e spec exactly once across batches', () => {
    const disk = walkE2eFiles('src').sort()
    const classified = listAllClassifiedE2eSpecs()
    expect(classified).toEqual(disk)

    const seen = new Map<string, string>()
    for (const batch of listE2eBatches()) {
      for (const spec of batch.specs) {
        const prior = seen.get(spec)
        expect(prior).toBeUndefined()
        seen.set(spec, batch.id)
      }
    }
  })

  it('should keep Cypress-parity batch ids for production diary folders', () => {
    for (const id of [
      'redirects',
      'link',
      'universal-search',
      'wallet',
      'wallet-dropdown',
      'mini-portfolio',
      'explore',
      'token-details',
      'permit2',
      'swap',
      'liquidity',
    ]) {
      expect(getE2eBatch(id)?.specs.length).toBeGreaterThan(0)
    }
  })

  it('should expose a non-empty default closed-loop batch list', () => {
    expect(listDefaultClosedLoopBatchIds().length).toBeGreaterThanOrEqual(10)
  })
})