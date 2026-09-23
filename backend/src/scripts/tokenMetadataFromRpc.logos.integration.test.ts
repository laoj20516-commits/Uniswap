/**
 * Integration: resolveProductionLogoUrl reads tokenlist logoURI from an isolated web dir.
 * Uses BACKEND_WEB_DIR + module cache clears (no jest.unstable_mockModule on an already-loaded graph).
 */
import { afterEach, beforeEach, describe, expect, it } from '@jest/globals'
import fs from 'fs'
import os from 'os'
import path from 'path'
import { clearLogoResolverCacheForTesting } from '../utils/tokenLogoResolver.js'
import {
  clearProductionLogoCacheForTesting,
  resolveProductionLogoUrl,
} from './tokenMetadataFromRpc.js'

describe('resolveProductionLogoUrl integration', () => {
  let tmpDir: string
  let webDir: string
  let previousBackendWebDir: string | undefined

  beforeEach(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'logo-resolve-'))
    webDir = path.join(tmpDir, 'web')
    fs.mkdirSync(webDir, { recursive: true })
    previousBackendWebDir = process.env.BACKEND_WEB_DIR
    process.env.BACKEND_WEB_DIR = webDir
    clearProductionLogoCacheForTesting()
    clearLogoResolverCacheForTesting()
  })

  afterEach(() => {
    if (previousBackendWebDir === undefined) {
      delete process.env.BACKEND_WEB_DIR
    } else {
      process.env.BACKEND_WEB_DIR = previousBackendWebDir
    }
    clearProductionLogoCacheForTesting()
    clearLogoResolverCacheForTesting()
    fs.rmSync(tmpDir, { recursive: true, force: true })
  })

  it('should resolve logo from tokenlist logoURI when present', () => {
    const chainId = 1
    const address = '0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa'
    const logoUrl = 'https://coin-images.coingecko.com/coins/images/99999/large/test-token.png'

    fs.writeFileSync(
      path.join(webDir, 'tokenlist.json'),
      JSON.stringify({
        tokens: [
          {
            chainId,
            address,
            symbol: 'TEST',
            name: 'Test Token',
            decimals: 18,
            logoURI: logoUrl,
          },
        ],
      }),
    )

    clearProductionLogoCacheForTesting()
    clearLogoResolverCacheForTesting()

    expect(resolveProductionLogoUrl(chainId, address)).toBe(logoUrl)
    expect(resolveProductionLogoUrl(137, address)).toBe(logoUrl)
  })
})
