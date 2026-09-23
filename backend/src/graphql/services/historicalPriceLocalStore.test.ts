import { afterEach, describe, expect, it } from '@jest/globals'
import fs from 'node:fs'
import fsp from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { Chain } from '../../types/chain.js'
import {
  atomicReplaceTextFile,
  mergeHistoricalPricePoints,
  normalizeHistoricalPriceStorageAddress,
  readHistoricalPriceFileFromDisk,
} from './historicalPriceLocalStore.js'

describe('historicalPriceLocalStore', () => {
  const tmpDirs: string[] = []

  afterEach(async () => {
    await Promise.all(
      tmpDirs.splice(0).map(async (dir) => {
        await fsp.rm(dir, { recursive: true, force: true })
      }),
    )
  })

  async function makeTempDir(): Promise<string> {
    const dir = await fsp.mkdtemp(path.join(os.tmpdir(), 'historical-price-'))
    tmpDirs.push(dir)
    return dir
  }

  it('mergeHistoricalPricePoints dedupes by timestamp and sorts ascending', () => {
    const merged = mergeHistoricalPricePoints(
      [
        { timestamp: 100, price: 1 },
        { timestamp: 200, price: 2 },
      ],
      [
        { timestamp: 200, price: 2.5 },
        { timestamp: 300, price: 3 },
      ],
    )
    expect(merged).toEqual([
      { timestamp: 100, price: 1 },
      { timestamp: 200, price: 2.5 },
      { timestamp: 300, price: 3 },
    ])
  })

  it('normalizeHistoricalPriceStorageAddress lowercases EVM addresses', () => {
    expect(
      normalizeHistoricalPriceStorageAddress(
        Chain.Ethereum,
        '0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48',
      ),
    ).toBe('0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48')
  })

  it('should atomically replace text so the primary file remains valid JSON after write', async () => {
    const dir = await makeTempDir()
    const target = path.join(dir, 'historicalPrice.json')
    await fsp.writeFile(
      target,
      `${JSON.stringify({ '1': { '0xabc': [{ timestamp: 1, price: 1 }] } }, null, 2)}\n`,
      'utf-8',
    )

    const next = {
      '1': {
        '0xabc': [
          { timestamp: 1, price: 1 },
          { timestamp: 2, price: 2 },
        ],
      },
    }
    await atomicReplaceTextFile(target, `${JSON.stringify(next, null, 2)}\n`)

    const parsed = JSON.parse(await fsp.readFile(target, 'utf-8')) as typeof next
    expect(parsed['1']?.['0xabc']).toHaveLength(2)
    expect(fs.readdirSync(dir).filter((name) => name.endsWith('.tmp'))).toEqual([])
  })

  it('should return empty object when historicalPrice file is truncated JSON', async () => {
    const dir = await makeTempDir()
    const target = path.join(dir, 'historicalPrice.json')
    await fsp.writeFile(target, '{\n  "1": {\n    "0xabc": "unterminated', 'utf-8')

    expect(readHistoricalPriceFileFromDisk(target)).toEqual({})
  })
})
