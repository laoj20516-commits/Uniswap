import * as fs from 'node:fs'
import * as os from 'node:os'
import * as path from 'node:path'
import { afterEach, describe, expect, it } from '@jest/globals'
import {
  mergeWebMirrorTokenListsWithDefault,
  parseTokenInfoFromJsonValue,
  WEB_MIRROR_TOKEN_LIST_SEGMENTS,
} from './mergeWebMirrorTokenLists.js'

function minimalTokenRow(overrides: Record<string, unknown> = {}) {
  return {
    chainId: 1,
    address: '0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48',
    decimals: 6,
    name: 'USD Coin',
    symbol: 'USDC',
    ...overrides,
  }
}

describe('parseTokenInfoFromJsonValue', () => {
  it('should parse a valid token without extensions', () => {
    const t = parseTokenInfoFromJsonValue(minimalTokenRow())
    expect(t).not.toBeNull()
    expect(t!.chainId).toBe(1)
    expect(t!.address).toBe('0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48')
    expect(t!.decimals).toBe(6)
    expect(t!.symbol).toBe('USDC')
    expect(t!.extensions).toBeUndefined()
  })

  it('should treat missing extensions as absent', () => {
    const row = minimalTokenRow()
    expect('extensions' in row).toBe(false)
    const t = parseTokenInfoFromJsonValue(row)
    expect(t).not.toBeNull()
    expect(t!.extensions).toBeUndefined()
  })

  it('should treat extensions null as no extensions and keep the token', () => {
    const t = parseTokenInfoFromJsonValue(minimalTokenRow({ extensions: null }))
    expect(t).not.toBeNull()
    expect(t!.extensions).toBeUndefined()
  })

  it('should accept empty extensions object', () => {
    const t = parseTokenInfoFromJsonValue(minimalTokenRow({ extensions: {} }))
    expect(t).not.toBeNull()
    expect(t!.extensions).toEqual({})
  })

  it('should accept schema-valid extensions', () => {
    const t = parseTokenInfoFromJsonValue(
      minimalTokenRow({ extensions: { color: '#000000' } }),
    )
    expect(t).not.toBeNull()
    expect(t!.extensions).toEqual({ color: '#000000' })
  })

  it('should return null when extensions is present but not an object', () => {
    expect(parseTokenInfoFromJsonValue(minimalTokenRow({ extensions: 'bad' }))).toBeNull()
    expect(parseTokenInfoFromJsonValue(minimalTokenRow({ extensions: [] }))).toBeNull()
  })

  it('should return null when extensions violates ExtensionMap (e.g. too many keys)', () => {
    const extensions = Object.fromEntries(
      Array.from({ length: 11 }, (_, i) => [`k${i}`, 'x']),
    )
    expect(parseTokenInfoFromJsonValue(minimalTokenRow({ extensions }))).toBeNull()
  })

  it('should return null for invalid required fields', () => {
    expect(parseTokenInfoFromJsonValue({})).toBeNull()
    expect(parseTokenInfoFromJsonValue(minimalTokenRow({ chainId: 'nope' }))).toBeNull()
    expect(parseTokenInfoFromJsonValue(minimalTokenRow({ address: 1 }))).toBeNull()
    expect(parseTokenInfoFromJsonValue(minimalTokenRow({ decimals: 256 }))).toBeNull()
  })

  it('should lowercase EVM addresses but not Solana (101)', () => {
    const evm = parseTokenInfoFromJsonValue(
      minimalTokenRow({
        chainId: 1,
        address: '0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48',
      }),
    )
    expect(evm!.address).toBe('0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48')

    const sol = parseTokenInfoFromJsonValue(
      minimalTokenRow({
        chainId: 101,
        address: 'So11111111111111111111111111111111111111112',
      }),
    )
    expect(sol!.address).toBe('So11111111111111111111111111111111111111112')
  })
})

describe('mergeWebMirrorTokenListsWithDefault', () => {
  let tmpRoot: string

  afterEach(() => {
    if (tmpRoot && fs.existsSync(tmpRoot)) {
      fs.rmSync(tmpRoot, { recursive: true, force: true })
    }
  })

  it('should merge tokens from first mirror path when default package is skipped', () => {
    tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'merge-web-mirror-'))

    const firstSegs = WEB_MIRROR_TOKEN_LIST_SEGMENTS[0]
    const listPath = path.join(tmpRoot, ...firstSegs)
    fs.mkdirSync(path.dirname(listPath), { recursive: true })

    const tokenList = {
      name: 'Test',
      timestamp: new Date().toISOString(),
      version: { major: 1, minor: 0, patch: 0 },
      tokens: [minimalTokenRow({ symbol: 'ABC' })],
    }
    fs.writeFileSync(listPath, JSON.stringify(tokenList), 'utf-8')

    const result = mergeWebMirrorTokenListsWithDefault(tmpRoot, {
      includeDefaultPackage: false,
      outputBasename: '_test.merged.json',
    })

    expect(result.tokenCount).toBe(1)
    expect(fs.existsSync(result.mergedPath)).toBe(true)
    const merged = JSON.parse(fs.readFileSync(result.mergedPath, 'utf-8')) as {
      tokens: { symbol: string }[]
    }
    expect(merged.tokens).toHaveLength(1)
    expect(merged.tokens[0].symbol).toBe('ABC')
    expect(result.summaryLines.some((l) => l.includes('+'))).toBe(true)
  })

  it('should throw when no list yields tokens', () => {
    tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'merge-web-mirror-empty-'))
    expect(() =>
      mergeWebMirrorTokenListsWithDefault(tmpRoot, { includeDefaultPackage: false }),
    ).toThrow(/no tokens merged/)
  })
})
