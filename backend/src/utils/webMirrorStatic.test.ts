import fs from 'fs'
import os from 'os'
import path from 'path'
import { afterEach, describe, expect, it } from '@jest/globals'
import { resolveWebMirrorLocalFilePath } from './webMirrorStatic.js'

function makeTempWebRoot(): string {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'web-mirror-test-'))
}

describe('resolveWebMirrorLocalFilePath', () => {
  let tempRoot: string

  afterEach(() => {
    if (tempRoot && fs.existsSync(tempRoot)) {
      fs.rmSync(tempRoot, { recursive: true, force: true })
    }
  })

  it('should resolve exact mirror path', () => {
    tempRoot = makeTempWebRoot()
    const rel = 'coin-images.coingecko.com/coins/images/6319/large/usdc.png'
    const abs = path.join(tempRoot, rel)
    fs.mkdirSync(path.dirname(abs), { recursive: true })
    fs.writeFileSync(abs, Buffer.from([1, 2, 3]))

    expect(resolveWebMirrorLocalFilePath([tempRoot], rel)).toBe(abs)
  })

  it('should fall back to another file in the same CoinGecko coin id folder when filename differs', () => {
    tempRoot = makeTempWebRoot()
    const localRel = 'coin-images.coingecko.com/coins/images/7598/large/wrapped_bitcoin_wbtc.png'
    const abs = path.join(tempRoot, localRel)
    fs.mkdirSync(path.dirname(abs), { recursive: true })
    fs.writeFileSync(abs, Buffer.from([1, 2, 3]))

    const requested = 'coin-images.coingecko.com/coins/images/7598/large/WBTCLOGO.png'
    expect(resolveWebMirrorLocalFilePath([tempRoot], requested)).toBe(abs)
  })

  it('should fall back across assets.coingecko.com and coin-images.coingecko.com hosts', () => {
    tempRoot = makeTempWebRoot()
    const localRel = 'assets.coingecko.com/coins/images/7598/thumb/wrapped_bitcoin_wbtc.png'
    const abs = path.join(tempRoot, localRel)
    fs.mkdirSync(path.dirname(abs), { recursive: true })
    fs.writeFileSync(abs, Buffer.from([1, 2, 3]))

    const requested = 'coin-images.coingecko.com/coins/images/7598/large/WBTCLOGO.png'
    expect(resolveWebMirrorLocalFilePath([tempRoot], requested)).toBe(abs)
  })

  it('should return null for unsafe paths', () => {
    tempRoot = makeTempWebRoot()
    expect(resolveWebMirrorLocalFilePath([tempRoot], '../secret.png')).toBeNull()
  })
})
