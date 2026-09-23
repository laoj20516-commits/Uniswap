import { beforeEach, describe, expect, it } from '@jest/globals'
import fs from 'node:fs'
import {
  getUrSyncTrackFilePath,
  readUrSyncTrack,
  resetUrSyncTrackCacheForTests,
  swapFieldCountFromTrack,
  swapUsesMinHopPriceX36,
} from './ur-sync-track.js'

describe('ur-sync-track', () => {
  beforeEach(() => {
    resetUrSyncTrackCacheForTests()
  })

  it('swapUsesMinHopPriceX36 is false for production router versions', () => {
    expect(swapUsesMinHopPriceX36('1.2')).toBe(false)
    expect(swapUsesMinHopPriceX36('2.0')).toBe(false)
  })

  it('swapUsesMinHopPriceX36 follows track when version is omitted', () => {
    expect(swapUsesMinHopPriceX36(undefined, 'mainnet')).toBe(false)
    expect(swapUsesMinHopPriceX36(undefined, 'upstream')).toBe(true)
    expect(swapFieldCountFromTrack('mainnet')).toBe(5)
    expect(swapFieldCountFromTrack('upstream')).toBe(6)
  })

  it('reads swapFieldCount from track file when present', () => {
    const trackPath = getUrSyncTrackFilePath()
    const hadFile = fs.existsSync(trackPath)
    const previous = hadFile ? fs.readFileSync(trackPath, 'utf8') : null
    try {
      fs.writeFileSync(trackPath, `${JSON.stringify({ track: 'mainnet', swapFieldCount: 5 }, null, 2)}\n`, 'utf8')
      resetUrSyncTrackCacheForTests()
      expect(readUrSyncTrack()?.track).toBe('mainnet')
      expect(swapUsesMinHopPriceX36(undefined)).toBe(false)
    } finally {
      resetUrSyncTrackCacheForTests()
      if (hadFile && previous) {
        fs.writeFileSync(trackPath, previous, 'utf8')
      } else if (!hadFile && fs.existsSync(trackPath)) {
        fs.unlinkSync(trackPath)
      }
    }
  })
})
